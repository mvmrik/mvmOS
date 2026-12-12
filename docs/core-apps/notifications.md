---
title: Notifications
category: Core apps
category_slug: core-apps
slug: notifications
order: 180
---
## Purpose

Notifications is the system-wide notification centre and taskbar bell. Apps can use it to bring an event back to the user’s attention.

## Capabilities

- Receive a title, message, and action link from any app.
- Show an unread count in the taskbar.
- Mark individual notices, groups of notices, or viewed notices as read.
- Delete old notifications.
- Open the relevant app or destination through an action attached to a notice. Clicking anywhere on a notice in the bell panel marks it read and runs its action, if it has one.
- Clear a notice automatically when the event it describes is settled elsewhere, for example a dose recorded from a Community card.
- Clear the app update notice automatically when no app updates remain after installation or a fresh update check.

## Desktop notices stay on the desktop

Every notice belongs to one of two audiences: the mvmOS desktop account, or an Apps Hub profile. System messages — updates, licence and app maintenance notices, anything the installation itself raises — belong to the desktop and are never shown on a public page, even when a Linux login and an Apps Hub profile happen to share the same name. A public page shows only the notices its own apps sent to that profile. The desktop bell continues to show everything addressed to the person using it.

## For app authors

An app backend can mark its own notices read for every recipient with `backend.notifications.resolve(app_id, refs)`, matched by the `ref` it gave each notice. Community cards do this automatically when an app uses the same key as the card key and the notice `ref`: once the card is completed, declined or cancelled, the bell notice is read too.

Keep notification messages specific and actionable. Avoid putting passwords, API keys, or sensitive content into a notification body, especially on shared installations.
