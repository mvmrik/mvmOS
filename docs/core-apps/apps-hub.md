---
title: Apps Hub
category: Core apps
category_slug: core-apps
slug: apps-hub
order: 170
---
## What Apps Hub is

Apps Hub is the public-facing layer of a self-hosted mvmOS installation. It lets selected installed apps be used outside the administrator’s Linux desktop: from a normal browser, a phone, a standalone public page, or an installable PWA. It is the boundary between private server administration and the public experiences an app chooses to offer.

## Public pages are separate from the desktop

A visitor to a public app does not receive a Linux account, a desktop session, Terminal access, or access to the server filesystem. Public users sign in to an Apps Hub profile that belongs only to that self-hosted installation. An administrator decides which installed apps may have a public page and can turn each public app on or off. When a public page is off, direct visits receive a clear private-page notice instead of the app content.

## Public profiles

Apps Hub provides lightweight profiles for people using public pages. A profile can have a username, display name, avatar, language, theme, font-size, date format, time format and currency preferences, favourites, notifications, and a session token. These display and regional choices follow the account between devices and are available to public apps, while leaving the browser or installation defaults in place until the profile chooses an override. Self-registration can be allowed or closed by the installation administrator; administrators can also create, edit, remove, or promote public profiles from Apps Hub.

Public themes choose contrasting text for accent backgrounds, including buttons and selections. This updates when switching between light, dark and automatic appearance, independently of the desktop theme.

Each profile can turn on two-factor authentication in **Settings → Security**. Scan the QR code or enter the secret key in an authenticator app, then confirm with the profile password and the app's six-digit code. Keep the setup key somewhere safe so you can restore it if you lose the app. Enabling this signs the profile out of its other sessions. New sign-ins on the public page and in the desktop Apps Hub then require a fresh code after the password. To turn it off, confirm with your password and a fresh code under Security.

A browser can hold several profiles at once. Choose **Sign in to another profile** in the profile menu of the public page, log in, and the profiles you have signed in to are listed in the same menu; picking one switches to it at once. The list stays in that browser only and the server learns nothing new. A profile whose sign-in has expired or ended elsewhere is dropped from the list when you try it, and logging out of one profile switches to another that is still signed in.

To sign in on a new device, choose **Sign in from another device** and keep the six-digit code visible. On a device already signed in to the correct profile, choose **Sign in on another device** from the public profile menu or **Approve a sign-in** from the desktop Apps Hub account tab. Enter the code to sign in automatically on the new device.

Codes expire after two minutes and can be used once. Approve only a request you started on a device you control. If the profile has two-factor authentication enabled, approval requires a session that already passed the second factor or a fresh authenticator code on the approving device.

The administrator can separately allow invitations. Each signed-in public user can then create a single-use registration link that expires after seven days, with up to 20 unused invitations at a time. Invitations may be used while public registration is open, or the administrator can close public registration and leave invitations enabled to make new accounts invitation-only. Used, expired, disabled, or otherwise invalid links cannot create an account. A user's own invitations are listed in the Invitations tab of the public Apps Hub page, reached from the profile menu: links still waiting show when they expire and can be copied again, accepted ones show who registered with them, and any invitation can be deleted, which stops a waiting link from working while an account created with it stays.

## Public app directory and PWA

The Apps Hub public portal lists the apps that the administrator has enabled for public access and that are available to the visitor’s profile. It is installable as a PWA, so it can be added to a phone or desktop home screen. Public app pages can also have their own standalone PWA; this is intentionally separate from the main mvmOS desktop PWA described in [[Mobile and PWA]].

An app whose public endpoint only answers requests from another page, such as statistics fetched by another application, is not offered as a public page to switch on. Its author marks it with `"public_api_only": true` in the app's manifest, and it keeps working wherever that other page uses it.

The Clipboard is a built-in app with a public page of its own, so it appears in this directory as soon as the administrator enables it. It lets a profile move text, photos and files between a phone and the computer; see [[Clipboard]].

## Units and live tiles

A profile can choose its own units for temperature, wind speed and pressure in its settings; the choice takes priority over the installation default on that profile's pages and in apps that show these values.

An app can show a small live value on its tile in the profile's home screen, for example today's weather or the number of events still ahead, in place of its usual icon. A value that is still being brought up to date appears slightly faded with a small spinner and refreshes by itself within moments. Only apps on the profile's home screen that the profile may open are asked, and only while the profile has Apps Hub open. The red badge on a tile is separate and still counts notifications.

## Each profile chooses its own home screen

The public portal has two views of the same list. **Apps** is the profile’s own home screen; **Store** is everything the administrator has published and made available to this profile, grouped by category, with a description for each app. Search in Store finds apps across all categories. Adding an app from the Store puts it on the home screen, removing it takes it off again.

Removing is only hiding: nothing the app stored for that profile is deleted, and adding the app back returns it exactly as it was. A brand-new profile starts with an empty home screen and builds it from the Store; profiles that were already using apps keep the ones they had opened.

The chosen apps, the sort order and the selected category belong to the profile and are kept on the server, so the same account sees the same home screen on a phone and on a computer. Set the Apps sort order under Settings → Apps. Favourites are available from the profile menu in the shared header.

## Switching public apps

The current app is shown as an icon in the shared public header, with its name in the tooltip. Up to three recent app icons offer direct shortcuts, using this browser's recent list and the profile's available apps. The app button opens Home and up to ten apps from your own home screen, following its selected category and alphabetical, recent or frequent order. The current app is also shown when it falls outside that list. Visitors without a profile see published apps that do not require profile-specific access, alphabetically. Opening an app here updates its usage history, and the menu closes with Escape or a tap outside.

Profile searches match names without case differences in any script, including Cyrillic.

## Community

Community is the default tab of the desktop Apps Hub window and a tab of the public Apps Hub page where signed-in profiles of the same installation share with each other. A post can be free text (links and YouTube addresses are recognised), up to four photos of up to 10 MB each, or a repost of someone's post. Others can like, comment on and repost it, and the author is notified of each. Older posts load on demand.

Each post has an audience: everyone with a profile, only the profile's favourites, or chosen people searched by name; chosen people are notified. Only posts for everyone can be reposted. The audience new posts start with is set in Settings under Sharing, and can still be changed for each post.

An application can send a private card directly to an Apps Hub profile. Important cards stay above the regular timeline while they need attention. **Later** moves a card to the regular timeline and leaves its actions available. The Community badge counts unread items and uses a distinct colour if any unread card is important. Reading a card clears its unread status. Game Hub uses these cards for invitations. Open an invitation to go directly to its game room, or decline it in Community.

An app backend publishes a card with `backend.community_cards.publish(app_id, key, recipient_id, ...)`. The key identifies a single event for that recipient. Publish accepts an optional author profile and expiry, an importance flag, and localized source, message, field and button labels. Fields can be text, numbers or a select. Each action declares the field IDs it submits and can designate itself as the primary action or indicate that it opens a page. An app can close its own pending cards with `finish(app_id, keys, state)` when the event changes elsewhere. When the app created a bell notification with the same key as its `ref`, closing the card or acting on it marks that notification read as well.

The app's `api.py`, `desktop.py` or legacy `backend.py` handles buttons in `_community_action(user_id, key, action, values, operation_id)`. The hook rechecks the recipient's access to the underlying event and uses the operation ID to make retries safe. It returns a state of `pending`, `completed`, `declined` or `cancelled`, and can return a same-origin path as `url`. Where availability can change elsewhere, an optional synchronous `_community_available(user_id, keys)` returns the keys that can still be acted on. The hooks are called internally for the signed-in recipient. An app can set `_mvm_private_action = True` on a public route handler to keep the request out of generic Community sharing and Automation triggers. The app can still publish intentional recipient-only cards.

Every public app page has a New post button in the shared header. It opens the composer from inside the app, and offers the recent things the visitor did in that app, such as adding a listing or logging a drink, as values to put into the text, so a post can be written in a moment. The list of recent activity is kept only in the visitor's own browser, is shown only to them and can be cleared. Texts can be saved as templates for an app, up to 50 for each app. Apps do not have to be written for this and none is named in it.

The public Settings page includes Appearance, Apps, Language and formats, Security, Sharing, Service keys, and, for profiles that have it, the API. Links to the API open that section.

## Profile-specific app visibility

Apps may opt in with `"public_profile_access": true` in their manifest and a synchronous private `_can_access_public(user_id)` hook in their own `app_api.py`. Core supplies the authenticated Apps Hub profile ID and permits visibility only when the hook returns exactly `True`. Without a profile, a callable hook or a successful check, a restricted app is hidden. Apps without the flag keep their existing visibility.

The same check applies to the public catalogue, adding an app to a profile’s home screen, recording an open and showing live activity. A previously saved home-screen entry does not override a revoked grant. This concerns the public Apps Hub catalogue, not the administrator’s installed-app list. The App API enable/disable switch controls app-to-app calls; it does not need to be enabled for this internal visibility hook.

Core contains no app IDs or app-specific sharing rules. Ownership, membership, roles and revocation belong to the app and its own database. The hook reads current permissions without writing data or calling external services. `public_directory: false` hides an app from the directory for everyone; profile-specific access decides separately for each visitor.

Hiding a card is not authorization. Each app must also check its own pages and API routes, enforce access to individual records and reject writes from viewers. Roles such as view and admin are defined by the app, not imposed by Apps Hub. Authors must test direct API requests, revoked access and failure of the hook, as well as the visible catalogue. Before releasing an app that requires this feature, its `min_core_version` must require a Core release that implements it.

## Service keys for outside services

Some apps need a key from an outside service, for example a Google Maps key. The app does not ask for it in its own settings. Its manifest only names the service (`"services": ["google_maps"]`), and the server hands the app the key of whoever is using it.

Each profile can save its own keys in **Apps Hub → Settings → Service keys**, as many as it wants, each with a name. A key is stored for that profile only, and the administrator can neither read nor remove it. By default a key works in every app that uses the service. To keep a different key for each app, tick the apps a key is limited to: it then works only in those apps and wins over the general key there. If two keys apply to the same app, the one added first is used, and the page says so.

The administrator can also add keys in the desktop **Apps Hub → Service keys** tab: pick the service (for example Google Maps), give the key a name and add it. Any number of keys can be added. Opening a key lists the installed apps that use its service; tick the apps the key is valid for, and for each app choose **All people** or **Selected people**, searching profiles by name. One app can use one key and another app a different one. A profile that is not covered, or an app that is not ticked, gets no key from it, and the app tells the person to add their own key or ask the administrator. If several keys fit the same person and app, the one added first is used. For services that allow personal keys, a profile's own key that applies to the app always wins over a shared one. Requests made with a shared key are billed to the account that owns it.

For Google Maps, the key reaches the person's browser because the map is loaded there. Simkl requests use the client ID on the server. Restrict it to your domain and to the services it needs in the service's own console.

## What is happening now

When an app reports live activity for a profile, the activity button in the public header keeps its usual clock icon and gains a green frame. A green dot travels around the frame while an activity is running; when all current activities are paused, the dot stays in place and the frame pulses. With reduced motion enabled, both indicators remain still. Opening it displays current items above the recent actions, with clocks and the actions each app offers. There is no separate strip below the header. The button is present only while there is live or recent activity.

The desktop has the same kind of button beside the notification bell, and phone users can reach it from the side panel. It can open the relevant desktop app, control a timer or share a recent action to Community. The desktop list is filtered to the signed-in Apps Hub profile; clearing it preserves other profiles' entries. Recent actions remain only in the browser, while current activities are read again from the server.

An app takes part by offering a `get_live_activity` function in its app API, and it is shown only for apps that the profile keeps on its home screen. It can provide ISO timestamps as `started_at` for a running timer and `activity_at` (or `created_at`) for other activity so Apps Hub can place the newest item first. The administrator's app-to-app switch is not needed, because the profile only reads its own data on its own page. An item can also carry compact buttons beside the timer — pause, resume, stop or done — each naming a function of the same app. The page can only run a button the app offered a moment before for that profile. The function is for the page itself and is not listed in the External APIs or in Automations.

## App-to-app communication

Apps Hub is also the switchboard for server-side app-to-app calls. An app may expose a small `app_api.py` surface, but Apps Hub keeps that API disabled until the administrator enables it for the target app. Calling apps use the central Apps Hub API rather than importing another app directly, so the permission gate remains enforceable. For any app that exposes one, Apps Hub also lists the individual actions it makes available — name, parameters, and a short description read straight from the function's own docstring — so an administrator can see exactly what an integration would be able to call before enabling it.

Enable an app API only when there is a concrete integration to support. It is a server-side trust decision: public-page access and app-to-app API access are separate controls.

With the External APIs Premium module, an administrator can separately open selected Store app APIs to scripts and programs outside mvmOS. A public app must be enabled in Apps Hub before it can be opened this way. Public profiles then see an API tab and make their own tokens, each limited to the functions selected for it; on installations without the module, the tab is absent entirely. The same functions and tokens are also served over MCP at `/pub/api/v1/mcp`, for AI clients such as Claude Code and Claude Desktop.

## Credits for public users

Credits are an optional Apps Hub Premium module for an installation. When the Credits module exists, each public profile has a balance and a visible transaction history. The feature is absent entirely on an installation without that module; public users do not see a purchase prompt.

An administrator can open any public user’s credit panel, add credits, deduct credits, provide a reason, and review the transaction history. Credits are not a payment processor: they are a balance controlled by the administrator of that self-hosted installation.

The same Premium module lets an administrator assign a separate public display name to Apps Hub or any published app. The custom name appears in the public page title, Apps Hub directory, and navigation while the internal app identifier and URL remain unchanged. On an installation without the module, the rename control remains visible in the desktop but opens the Premium prompt; public pages simply use the original app names.

## Free versus credit-priced features

An app can declare the features or services that it is able to charge for. In the **Paid Apps** tab of the Apps Hub window, the administrator sees every installed app that declares such a feature, whether or not the app has a public page, and chooses the price for each one:

- A price of `0` keeps that feature free for public users.
- A positive price makes the app deduct that number of credits when the user chooses the feature.
- The administrator can change a price later without changing the app code.
- Prices are always set here; an app does not add its own price or quota settings.

AI integrations that use mvmAI apply the user's connection settings before charging. A connection can make text and image generation free independently. For a priced AI action, the shared dialog shows the amount and asks for confirmation. If the balance is too low, it shows the required amount and the current balance.

Apps use the central credit service to charge or grant balances. Charges are atomic and idempotent, which prevents a retried request or two simultaneous requests from charging the same action twice. An app can also grant credits for a reward, correction, refund, or other workflow chosen by the installation administrator.

## Browser extensions

Some installed apps can provide a companion browser extension. mvmOS generates the shared extension shell from the app’s declared metadata and can target Chrome and Firefox. The extension connects to the user’s chosen self-hosted mvmOS server; it is not a browser extension operated by a central mvmOS cloud.

Apps Hub has its own extension, mvmOS Apps, offered from the extension button in the Apps Hub window. Its popup shows the Apps Hub public page of your server, with the usual header, so you can move from one public app to another inside the popup, and it reopens on the page you were on last time; the home button returns to Apps Hub. A public app shown in it can learn which site the current browser tab is on and, when you ask it to, read that page as you see it. It can also ask to read up to twenty other pages of the same site, one after another in that tab, as you see them when signed in there. Before that, the popup lists the pages and asks you, and you can allow it once or for that app on that site from then on. Public apps in the popup can use the shared date and time control like anywhere else. Outside the extension, public pages behave as before.

Extensions request only the permissions declared by the app. Apps can declare optional website access so the browser can ask for it when a feature needs it. Review the app’s extension description, browser permissions, host permissions, and supported browser versions before installing it.
For apps with both Chrome and Firefox builds, the window footer opens a download dialog where you can choose either browser.

An extension can also provide its own popup controls inside the browser. This lets a companion extension pair with a desktop app and show permission or approval controls independently of the app’s public page.

## Operating Apps Hub safely

- Enable public pages only for apps that are ready to be exposed.
- Use HTTPS for all public pages.
- Close public registration when you do not need new accounts.
- If invitations are enabled, treat invitation links as temporary registration credentials and share them only with their intended recipient.
- Enable app-to-app APIs only for the specific integration you intend to use.
- Treat public-user administration and credit changes as sensitive operational actions.
- Review browser extension permissions before installation.

## Profile menu in desktop app windows

Apps that require Apps Hub show the signed-in profile avatar in their desktop title bar. Open it to view the account, open that app’s settings when available, or sign out. Apps Hub sign-in remains separate from the Linux desktop session. Phone windows retain their existing controls.

## Administrator managed service identities

Core 1.22.0 adds Simkl to Service keys. The administrator adds and shares its client ID with allowed apps and profiles; Simkl is not offered as a personal key. The form shows the installation’s origin to register as the return address. An app can then let each profile connect its own service account. A profile connection is separate from the shared client ID. Google Maps retains the existing personal-key precedence.
