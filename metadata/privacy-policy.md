# iSyndicate Privacy Policy

Last updated: [EFFECTIVE DATE — set this on the day you publish]

This privacy policy describes what data the iSyndicate game ("iSyndicate",
"the game", "we") collects, why, and what your choices are. It is written to
match how the game actually works today — we keep it deliberately small
because the game collects deliberately little.

> **Before publishing:** replace `[DEVELOPER EMAIL]` (used twice below) with
> a real monitored inbox, fill in the effective date, and host this policy
> (or the companion `privacy-policy.html`) at a public URL. Both stores
> require a live privacy-policy URL before submission.

## The short version

- You play under a username you invent. There is **no password, no email
  address, and no real name** attached to an account. Instead of a
  password, the game keeps a random session token on your device (only a
  cryptographic hash of it is stored on the server).
- The only personal-ish data we store is that username plus your gameplay
  progress, on our own game server.
- No advertising, no analytics, no tracking, no third-party SDKs, no data
  brokers, no sale of data. Ever.
- There are no purchases in the game, so we never see payment information.

## What we collect and store

When you enter a username on the login screen, the game server creates (or
re-opens) an account and stores the following in the game's database:

| Data | Why it exists |
| --- | --- |
| **Username** — the alias you choose (max 24 characters) | It is your account name and the name other players see |
| **Internal account ID and recruit code** — random values we generate | The ID links your progress to your account; the 5-character recruit code is how other players add you to their mob — it is yours to share publicly and is **not** a credential |
| **Recovery key** — a random 8-character key we generate | This is your account credential (see Account security below): it proves the account is yours when you recover it on a new device, and confirms account deletion. It is shown only to you, inside your own Mob tab |
| **Session token hash** — when your account is created, the game generates a random session token for your device; we store **only its SHA-256 hash**, never the token itself | It proves that requests from your device belong to your account, so a username alone can't open your account. Recovering your account on a new device replaces (rotates) the token |
| **Gameplay data** — level, experience, energy/stamina/health, virtual cash and bank balance, items owned, properties owned, mob members, and a short in-game activity log (recent missions, fights, bank and income events) | This *is* your saved game; the game cannot function without it |
| **Account creation timestamp** | Basic record-keeping for the account |

Your gameplay happens against our server, so this data lives on the server,
not just on your phone. Data is transmitted between the app and the server
over HTTPS.

**Stored on your device:** the app saves your username and your session
token in the app's local storage on your device, so you stay signed in
between launches without typing anything. Nothing else is stored on the
device by the game. Uninstalling the app removes the saved username and
token; it does not delete your server account (see Deletion below), and
you can get back into that account on a new device with your username and
your recovery key.

## What other players can see

iSyndicate is multiplayer. Other players can see your **username, level, and
mob size** (for example in the fight list), and your username appears in
other players' in-game activity logs when you interact (attacking them,
joining their mob, and so on). Neither of your codes is displayed to
other players anywhere in the game — both appear only inside your own
Mob tab. Your recruit code becomes known to other players only when
*you* choose to share it with them; your recovery key is never shown to
anyone but you. Nothing else about your account is shown to other
players.

## What we do NOT collect

- No email address, password, real name, phone number, or postal address
- No location data (precise or approximate)
- No contacts, photos, microphone, camera, or files from your device
- No device identifiers, advertising IDs, or hardware fingerprints
- No financial or payment information — the game has no purchases
- No health or fitness data
- No browsing history, and no activity outside the game
- No analytics, crash-reporting, or usage statistics
- No cookies or cross-app / cross-site tracking of any kind

The game contains no third-party SDKs, no advertising networks, and no
analytics services.

## How your data is used, and sharing

Your data is used for one purpose only: **operating the game** — saving
your progress, running missions and fights, and displaying the multiplayer
elements described above.

- We **do not sell** your data.
- We **do not share** your data with third parties for marketing,
  advertising, analytics, or any other purpose.
- The only disclosure we would ever make is if we were legally compelled
  to (for example, a valid court order) — and with alias-only accounts
  there is very little to disclose.

## Account security — please read this

There is no password, but your account is not open to anyone who knows
your username. When your account is created, the server issues a random
**session token** that lives only on your device, and the app sends it
with every request. The server stores only a cryptographic **hash**
(SHA-256) of the token — never the token itself — so even we could not
reconstruct it, and typing your username on another device is **not**
enough to open your account.

Every account has two codes — don't mix them up:

- Your **recruit code** (5 characters) is for recruiting: share it
  publicly so other players can add you to their mob. It is **not** a
  credential — knowing it gives nobody access to your account.
- Your **recovery key** (8 characters) is your credential. If you lose
  your device, enter your username and your recovery key on the new
  device and you're back in — doing so issues a fresh token and signs
  the old device out.

That makes the recovery key a real credential:

- **Keep your recovery key private.** Anyone who has both your username
  and your recovery key can take over your account from a new device,
  and there is no other way to prove an account is yours — no email
  reset exists. (Recovery attempts are rate-limited and lock after
  repeated failures, but a leaked key is a leaked account.)
- Choose a username that is **not** your real name and contains no
  personal information.

## Data retention and deletion

We keep your account and gameplay data for as long as your account exists,
so your empire is still there when you come back.

**Deleting your account:** you can delete your account yourself,
instantly, in the app: open the **Mob** tab, scroll to **Danger Zone**,
tap **Delete Account**, and enter your recovery key to confirm. Your
account is removed from the game database right away, and you are also
removed from other players' mob lists. If you can't get into the app, you
can instead email **[DEVELOPER EMAIL]** with your username and your
recovery key; we will delete the account within 30 days of a verified
request and confirm by reply. Deletion is permanent — deleted progress
cannot be restored, and signing in again with the same username creates a
brand-new account.

## Children

iSyndicate is a crime-themed game rated **17+** and is **not directed at
children**. We do not knowingly collect data from children under 13. If you
believe a child under 13 has created an account, contact us at
**[DEVELOPER EMAIL]** and we will delete it.

## Changes to this policy

If the game's data practices change (for example, if analytics or purchases
are ever added), we will update this policy and its "last updated" date
before the change takes effect, and the new practices will be reflected in
the app stores' privacy disclosures.

## Contact

Questions, deletion requests, or anything else about privacy:

**[DEVELOPER EMAIL]**
