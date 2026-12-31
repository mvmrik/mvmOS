---
title: Automations
category: Core apps
category_slug: core-apps
slug: automations
order: 187
---
## Purpose

Automations lets apps act on their own. A rule says when it runs, what has to be true, and what to do: for example, react to a new entry in an installed app, send a notification every weekday at eight, or switch something on when a value drops below a limit and off again two hours later. Apps do not have to be written for it. Automations works with every installed app that offers functions to Apps Hub, the same functions the External APIs in [[Settings]] use.

## Building a rule

Open Automations from the Start menu and choose New rule. A rule is built from top to bottom in three steps.

- **When**: choose the app first, then what starts the rule:
  - something that happens in it, such as Add entry;
  - Every day at a time, with the time of day and the days of the week it runs on (all seven unless you turn some off);
  - When a value changes: a number the app reports, such as a temperature, compared with a value. The rule runs when the comparison becomes true and not again while it stays true; it can run again after it has been false.

  Everything after this starts from the chosen app, so it is never asked for twice.
- **Only if** (optional): compare a number the app reports right now, such as a daily total, with a value, or a value the event itself carried, listed under This event: which task was completed, which category was changed, how many millilitres the drink had. Values that point to something in the app are chosen from a list of your own items. With more than one condition, choose whether all of them must be true or at least one, for example to react when either of two tasks is completed. Run now and a time of day carry no event values, so a condition on them does not hold then.
- **Then**: one or more actions, done one after another. The chosen app's own functions are listed first, followed by Wait and Send me a notification. Each function shows its fields with their names; fields that refer to something in the app, such as a category or a recorded entry, are chosen from a list of your own items. Wait pauses for 1 minute up to 7 days before the next action, for example to switch a device off two hours after switching it on.

At most once a day keeps a rule from running more than once on the same day. A notification can use `{rule}` for the rule's name and `{day}` for today's date.

The list shows every rule with a switch to turn it on or off, a short summary, and the result of its last run. Run now runs a rule straight away, and Journal shows its last runs with what was done or why it stopped. A run that is in a Wait shows Waiting and the time it goes on.

Apps can also offer their own, easier editor for these rules. Smart Home does this for your devices: the rules it makes are ordinary rules, listed here as well, with the same journal and switch.

## Rules between apps

A rule that reads a value from another app, calls another app's function or sends a web request is a rule between apps. This is a Premium feature and the server owner turns it on in the Automations window's gear, under Settings → Automations. The change applies at once, also in an Automations window that is already open. When it is off, other apps simply do not appear in the editor, and an existing rule that uses them stops with an explanation in its journal instead of running halfway.

A web request is a POST with JSON containing the rule's name, the app, the event, the message and the time. It may only go to a public internet address, never to the server itself or its local network, and redirects are not followed.

## When rules run

A rule with an event runs when that thing happens in the app, whether it was done in the app's window, on its public page or through the External APIs. The app's own request is what starts the rule. A rule with a time of day runs once at that minute, on the chosen days. A rule started by a value is checked once a minute, so it reacts within about a minute. All times are the server's local time.

The rest of a run after a Wait is kept on the server, so it goes on at its time even if the server restarts in between. Changing or deleting a rule drops a run that is still waiting; turning a rule off does not, so an action already planned, such as switching a device off again, still happens.

When an app cannot do a step for a passing reason, for example a device is offline or its cloud does not answer, the step is tried again once a minute, up to 30 times, and the rest of the run waits for it. The journal shows the first failed try and the result. If the step still fails after the last try, the run stops and the owner of the rule gets a notification. A step that cannot work at all, such as a function that is no longer offered, is not retried.

Actions done by a rule never start other rules, so rules cannot set each other off in a loop, and a single rule runs at most 30 times an hour.

## Who can see what

Rules belong to the Apps Hub profile the browser is signed in to, and the desktop window asks for a sign-in when there is none. Every value a rule reads and every action it takes is done as that profile, so a rule only ever sees and changes its owner's own data.

A profile can use only apps whose app-to-app API the administrator has enabled in Apps Hub, that the profile may see in Apps Hub, and that are public. An Apps Hub administrator can also use apps that are not public. This is checked when the editor lists the apps, when a rule is saved and every time it runs, so a rule stops with an explanation in its journal as soon as its app is no longer available to its owner.

## Public page

Automations has a public page at `/pub/automations/` with the same editor, reachable from Apps Hub like other public apps. It is turned off by default; an administrator switches it on in Apps Hub. When it is off the page and its API answer that the app is private.
