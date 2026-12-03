"""Local terminal transport for mvmOS-managed SSH. Linux peer credentials scope every request."""

import array
import asyncio
import hashlib
import json
import logging
import os
import pwd
import re
import signal
import socket
import struct
import subprocess
import threading
from pathlib import Path

from fastapi import HTTPException

from . import ssh_connections

ROOT = Path(__file__).resolve().parents[1]
ADDRESS = "\0mvmos-ssh-" + hashlib.sha256(os.fsencode(ROOT)).hexdigest()[:32]
LIMIT = 32768
_clients = threading.BoundedSemaphore(32)
_peers = set()
_peers_lock = threading.Lock()
_listener = None


def _serve(peer):
    descriptors = array.array("i")
    process = None
    with peer:
        try:
            peer.settimeout(4)
            _, uid, _ = struct.unpack("3i", peer.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
            owner = pwd.getpwuid(uid).pw_name
            data, controls, flags, _ = peer.recvmsg(LIMIT, socket.CMSG_SPACE(3 * descriptors.itemsize), socket.MSG_CMSG_CLOEXEC)
            for level, kind, value in controls:
                if level == socket.SOL_SOCKET and kind == socket.SCM_RIGHTS:
                    descriptors.frombytes(value)
            if flags & (socket.MSG_TRUNC | socket.MSG_CTRUNC) or len(descriptors) != 3:
                raise ValueError("Invalid mvmssh request")
            alias, command, term = json.loads(data)
            if not isinstance(alias, str) or not alias or len(alias) > 120 or "\0" in alias:
                raise ValueError("Invalid SSH connection name")
            if command is not None and (not isinstance(command, str) or not command or "\0" in command):
                raise ValueError("Invalid remote command")
            if not isinstance(term, str) or not re.fullmatch(r"[A-Za-z0-9._+-]{1,64}", term):
                term = "dumb"
            row = ssh_connections.resolve_alias(owner, alias)
            if not ssh_connections.allowed_now(row):
                raise HTTPException(403, "This SSH connection is not allowed at the moment")
            base = ssh_connections._ssh_base(row)
            # First option wins in OpenSSH. Disable multiplexing and local escape commands for terminal sessions.
            tty = "-tt" if command is None and os.isatty(descriptors[0]) else "-T"
            argv = [base[0], "-F", "/dev/null", "-o", "ControlMaster=no", "-o", "ControlPath=none",
                    "-e", "none", tty, *base[1:]]
            if command is not None:
                argv.append(command)
            process = subprocess.Popen(argv, stdin=descriptors[0], stdout=descriptors[1], stderr=descriptors[2],
                                       env={"PATH": os.defpath, "TERM": term}, start_new_session=True)
            peer.settimeout(1)
            while process.poll() is None:
                current = ssh_connections._load(row["id"])
                if (not current or not ssh_connections.allowed_now(current)
                        or any(current[key] != row[key] for key in ("owner", "host", "port", "username"))):
                    raise HTTPException(403, "The SSH connection is no longer available")
                try:
                    update = peer.recv(1)
                except TimeoutError:
                    continue
                if not update:
                    return
                if update == b"W":
                    process.send_signal(signal.SIGWINCH)
            peer.send(json.dumps({"code": process.returncode}).encode())
        except (HTTPException, ValueError, TypeError, KeyError) as exc:
            error = exc.detail if isinstance(exc, HTTPException) else str(exc)
            try:
                peer.send(json.dumps({"error": error}).encode())
            except OSError:
                pass
        except OSError:
            try:
                peer.send(b'{"error":"Could not open the managed SSH connection"}')
            except OSError:
                pass
        finally:
            for fd in descriptors:
                os.close(fd)
            if process and process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


def _handle(peer):
    try:
        _serve(peer)
    finally:
        with _peers_lock:
            _peers.discard(peer)
        _clients.release()


def start():
    global _listener
    loop = asyncio.get_running_loop()
    listener = socket.socket(socket.AF_UNIX, socket.SOCK_SEQPACKET)
    try:
        listener.bind(ADDRESS)
        listener.listen(16)
        listener.setblocking(False)
    except OSError:
        listener.close()
        logging.getLogger(__name__).exception("Could not start the mvmssh listener")
        return

    def accept():
        peer, _ = listener.accept()
        if _clients.acquire(blocking=False):
            with _peers_lock:
                _peers.add(peer)
            threading.Thread(target=_handle, args=(peer,), daemon=True).start()
        else:
            peer.close()

    loop.add_reader(listener, accept)
    _listener = listener


def stop():
    global _listener
    if _listener is not None:
        asyncio.get_running_loop().remove_reader(_listener)
        _listener.close()
        _listener = None
        with _peers_lock:
            for peer in _peers:
                try:
                    peer.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass
