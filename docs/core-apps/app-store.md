---
title: App Store
category: Core apps
category_slug: core-apps
slug: app-store
order: 140
---
## Purpose

App Store is the desktop client for browsing, installing, updating, and configuring Store apps, widgets, and themes.

## Capabilities

- Browse apps by category from Store manifests.
- See the newest major edition of an app in the catalog and install an earlier edition from its detail page. Each edition has its own data and updates.
- Search a whole store from its own tab, across every category at once.
- Install and update apps from the same interface, including a batch update that asks for backend approval once and leaves any failed update available to retry.
- Manage widget and theme stores.
- Open an app’s own settings form when the app provides one.
- Ask for confirmation before an installation that needs a server backend.
- Show which apps have a licensed Premium build available.
- Read translated short and full descriptions, capabilities and Premium features from the selected store's repository, falling back to English when a translation is unavailable. Listing texts are cached for one hour.

## Administrator confirmation

Adding or removing stores, installing or updating apps, widgets and themes, and uninstalling them require administrator rights checked by the server. Root proceeds directly; a sudo user confirms their own Linux password, with the confirmation reused for fifteen minutes without use.

## Before installing

Read an app’s documentation, required permissions, integrations, and storage behaviour. Back up app data before major updates. Store apps are separate from Core and can add their own server-side services.
