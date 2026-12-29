# rev0-apps

The ready made apps of [rev0](https://rev0.codes), one folder per app.

| Folder | What it is |
| --- | --- |
| `crm` | **CRM**. Contacts, companies and deals in four stages, with follow ups drafted for you. |
| `inbox` | **Inbox**. Your mail, read every 15 minutes, with replies you send from the app and the CRM's contact beside each message. |
| `calendar` | **Calendar**. Your week and your day, clashes flagged, invites you send from the app, other time zones beside your hours, and a Calls room for a meeting with a contact. |
| `messaging` | **Messaging**. Your WhatsApp chats, the ones waiting for your reply first, with the CRM's contact, their mail and their meetings beside each chat. |
| `calls` | **Calls**. A room for each call, on Jitsi or a call service of yours, with notes filed in the CRM and next steps offered to Issues. |
| `issues` | **Issues**. What is assigned to you on GitHub, Linear or Jira, with comments you post from the app and next steps other apps offer. |
| `home` | **Home**. One list of what waits on you across your apps: unread mail, invites, follow ups, issues, WhatsApp chats and tickets waiting on you. |

A rev0 board reads this repository, offers its apps under **Apps > New app** and brings their
updates to the boards that use them. An update is tried on a copy first, keeps the data and the
changes of the person who uses the app, and waits for their **Allow** when it asks for more
access.

## An app is a folder

```text
app.toml            what the app is, shows, runs and may reach
ui/                 its page, scripts and styles
jobs/*.js           its jobs
migrations/*.sql    its own database, applied in order
```

The format is described at [rev0.codes/docs](https://rev0.codes/docs/reference/apps/).

## Use your own

A board takes apps from any git repository, folder or .zip file, not only from here. Add yours in
**Settings > Apps**, or paste its link under **Apps > New app**.

## index.json

It lists the apps in the order a board shows them, with the SHA-256 of each file.

## Licence

MIT, see [LICENSE](LICENSE).
