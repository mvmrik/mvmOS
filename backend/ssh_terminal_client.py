"""Connect through the mvmOS installation that owns this executable."""

import array
import hashlib
import json
import os
import signal
import socket
import struct
import sys
from pathlib import Path


def main(args):
    if not args or args == ["--help"]:
        print("Usage: mvmssh NAME_OR_ID [-- 'REMOTE_COMMAND']")
        return 0 if args else 2
    split = args.index("--") if "--" in args else len(args)
    tail = args[split + 1:]
    if not split or (split != len(args) and len(tail) != 1):
        print("Usage: mvmssh NAME_OR_ID [-- 'REMOTE_COMMAND']", file=sys.stderr)
        return 2
    root = Path(__file__).resolve().parents[1]
    address = "\0mvmos-ssh-" + hashlib.sha256(os.fsencode(root)).hexdigest()[:32]
    request = json.dumps([" ".join(args[:split]), tail[0] if tail else None, os.getenv("TERM", "dumb")]).encode()
    if len(request) > 32768:
        print("mvmssh: command is too long", file=sys.stderr)
        return 2
    with socket.socket(socket.AF_UNIX, socket.SOCK_SEQPACKET) as peer:
        try:
            peer.connect(address)
            _, uid, _ = struct.unpack("3i", peer.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
            if uid != 0:
                raise PermissionError("mvmOS SSH service must run as root")
            peer.sendmsg([request], [(socket.SOL_SOCKET, socket.SCM_RIGHTS, array.array("i", [0, 1, 2]))])

            def resize(*_):
                try:
                    peer.send(b"W", socket.MSG_DONTWAIT)
                except OSError:
                    pass

            signal.signal(signal.SIGWINCH, resize)
            response = peer.recv(32768)
            if not response:
                raise OSError("mvmOS SSH service disconnected")
            result = json.loads(response)
            if "error" in result:
                raise OSError(result["error"])
            code = result["code"]
            return code if code >= 0 else 128 - code
        except (OSError, ValueError) as exc:
            print(f"mvmssh: {exc}", file=sys.stderr)
            return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
