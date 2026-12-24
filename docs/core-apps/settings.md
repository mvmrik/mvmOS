---
title: Settings
category: Core apps
category_slug: core-apps
slug: settings
order: 160
---
## Purpose

Settings collects system-level configuration in one desktop window. Its home screen groups controls by topic and can search settings by name; choose a group to see its related tabs. Apps that register their own settings can also be opened from this area.

## Areas covered

- Display, wallpaper, and screensaver preferences. Besides a logo, a picture or a folder of pictures, the wallpaper can be a live theme: an installed app that offers one draws the whole desktop background behind the icons and windows and keeps updating, but never receives the mouse. If that app is removed, the wallpaper returns to the logo. The screensaver can likewise be drawn by an installed app that offers one: it fills the screen, never receives input, and any key or mouse movement wakes the desktop as usual.
- Regional format and language, including the units used for temperature (°C or °F), wind speed (km/h, m/s, mph or knots) and pressure (hPa, mmHg or inHg). Apps that show these values follow the choice, and a signed-in Apps Hub profile can set its own.
- Default apps, which decide the app that opens each file type from File Manager and the desktop, including types added by Store apps.
- Start Menu configuration.
- Backups, SSH access (incoming keys and outgoing connections to other servers), and local user accounts.
- System information and Core updates.
- The Setup Wizard, which can be reopened after first login to review regional, privacy, app, and Premium choices.
- Optional anonymous usage statistics, off until someone turns them on, asked once by the Setup Wizard and changeable at any time from the System section.
- The subscription area for activating, checking or removing a Premium licence.
- External APIs, where a server owner can choose which built-in or Store app APIs may be reached from outside mvmOS. This Premium capability keeps its controls visible in the desktop for an owner without Premium, but opening or changing it shows the Premium prompt instead.
- Automations, where the server owner decides whether rules in [[Automations]] may work between apps. Rules between apps are a Premium capability; without Premium the switch is visible but opens the Premium prompt.

When External APIs are available, the owner can create tokens for built-in APIs. A token is shown only once, can be restricted to selected functions, and can be deleted immediately if it is no longer needed. Store apps that the owner opens to external APIs can instead be used by Apps Hub profiles: each profile creates and manages its own restricted tokens from the API tab on the public Apps Hub page. Tokens are sent in an `Authorization: Bearer` header and never in an address. A token given full or read-only access to an app follows that app, so functions added or removed later apply to it at once without issuing a new token.

The same functions and tokens are also offered as an MCP server, so an AI client such as Claude Code or Claude Desktop can use the apps that were opened to external APIs. The address is `/pub/api/v1/mcp` for all of them or `/pub/api/v1/mcp/<app>` for one app, and the token goes in the `Authorization: Bearer` header or in `X-Api-Key`. An app appears only after it was opened here. An administrator can also describe an own app, such as a Laravel project, with web requests or commands as its tools, at `/pub/api/v1/mcp/c/<name>`. The mvmAI app manages the addresses and tokens in its MCP server tab.

When a connection is created, the owner chooses how the client connects. An OAuth invitation, the default, is one address with a single-use code that is valid for 24 hours: the AI client opens it, asks for approval and receives its own access keys, which last one hour and renew themselves. No secret has to be copied. Making a new invitation for the same connection ends the old one. An API token is the second choice, for clients that cannot use OAuth and for scripts. Any `https` address, a local `http` address and the special addresses of desktop apps are accepted for the return of the client; others are refused. The name an AI client proposes for the connection is the domain of the installation, with the app's name added when the address covers only one app.

Every connection can also have a validity period: no end, one week, one month, three months, one year or a chosen date. It is checked on every request, can be changed under Edit, and extending an expired connection brings it back.

## Administrator confirmation

System changes, user administration, Core updates and creating, downloading or deleting backups require server-checked administrator rights. A sudo user confirms their own password and the confirmation lasts for fifteen minutes without use. Apps can open a Settings category directly; it opens the category’s first tab, while a matching tab id takes precedence.

## Change safely

Changes to users, SSH, backups, and updates can affect access to the whole installation. Make a backup first and keep a separate administrator path available before changing remote-access settings.
