# iSyndicate — Privacy Questionnaires: Apple Labels + Google Play Data Safety

Ready-to-enter answers for both stores' privacy questionnaires, derived
from the game's actual code (server database schema, API routes, and the
client) as of November 2026. If a feature is ever added — analytics, ads,
accounts with email, purchases — these answers must be revisited before
the next submission.

**Ground truth in one paragraph:** accounts are a player-chosen username
only (no password, no email). The server stores the username, a random
internal account ID, a random 5-character **recruit code** (public — the
player shares it so others can add them to a mob; it is not a
credential), a random private 8-character **recovery key** (the account
credential, shown only to the owner), an account creation timestamp, and
the player's gameplay state in its own database. Sign-in is
password-free but token-bound: at account creation the server issues a
random device session token and stores only its SHA-256 hash; the token
itself lives in the app's local storage on the device and is sent with
every request, so a username alone no longer opens an account. The
recovery key — never the recruit code — is what recovers the account on
a new device, rotating the token. The app stores the username and the
session token in local storage on the device so the player stays signed
in. There are no third-party SDKs, no analytics, no advertising, no
crash reporting, no purchases, and no data is shared with or sold to
anyone.

---

## Apple — App Privacy ("nutrition label"), App Store Connect

### Summary answers
- **Data used to track you:** None
- **Data linked to the user:** Identifiers (User ID) and User Content
  (Gameplay Content) — purpose: App Functionality only
- **Data not linked to the user:** None
- **Third-party data collection:** None (no SDKs, no partners)

### Detail, category by category

| Apple data type | Collected? | Answer / notes |
| --- | --- | --- |
| Contact Info (name, email, phone, address) | **No** | The username is an alias, declared under Identifiers → User ID, not as a name. No email/phone/address fields exist anywhere. |
| Health & Fitness | No | In-game "health" is a character stat, not health data. |
| Financial Info | No | No purchases and no payment collection. In-game cash/bank balances are gameplay state (below). |
| Location | No | No location APIs are used, precise or coarse. |
| Sensitive Info | No | — |
| Contacts | No | The app never accesses the address book. "Mob members" are other players, added by recruit code inside the game. |
| User Content → **Gameplay Content** | **Yes — linked, App Functionality** | Level/XP, stats, virtual cash and bank balance, inventory, properties, mob members, and the in-game activity log, all stored on the game server as the player's saved game. |
| Browsing History | No | No web content is browsed in the app. |
| Search History | No | — |
| Identifiers → **User ID** | **Yes — linked, App Functionality** | The player-chosen username, plus the server-generated account ID, recruit code, and private recovery key tied to it. The server also stores a SHA-256 hash of the device's session token (the token itself exists only on the device) to authenticate that account's requests. |
| Identifiers → Device ID | No | No device identifier is read or generated — the session token is a random credential issued by the game server, not derived from the device. |
| Purchases | No | The app has no purchases. |
| Usage Data (product interaction, advertising data) | No | No analytics of any kind. The server processes gameplay requests because the game is server-driven — that is app functionality (the saved game above), not usage-data collection. |
| Diagnostics (crash/performance data) | No | No crash reporting or performance SDK. |
| Other Data | No | Beyond the items above. (The account creation timestamp rides along with the User ID / gameplay record.) |

- **Used for tracking (cross-app/company)?** No — declare "None" for the
  tracking section.
- **Privacy manifest (`PrivacyInfo.xcprivacy`):** already bundled with the
  iOS build. Keep the App Store Connect label consistent with it. ⚠️ The
  earlier draft note in `metadata/app-store-listing.md` declared *only*
  "User ID". This analysis says **Gameplay Content** should be declared
  too — saved game state synced to a server is exactly what that category
  covers. Declaring both is the conservative, accurate choice.

---

## Google Play — Data Safety section, Play Console

### Headline answers
- **Does the app collect or share any user data?** Collects: **yes**.
  Shares: **no**.
- **Is all collected data encrypted in transit?** **Yes** — the app talks
  to the game server over HTTPS.
- **Do you provide a way for users to request data deletion?** **Yes** —
  self-serve in-app deletion (instant), a public web deletion page, and an
  email request fallback (see Deletion, below).

### Data collected — declare exactly these two types

| Play data type | Collected | Shared | Required or optional | Purpose | Notes |
| --- | --- | --- | --- | --- | --- |
| Personal info → **User IDs** | Yes | No | Required (account can't exist without it) | App functionality; Account management | The player-chosen username and the server-generated internal account ID / recruit code / private recovery key, plus a server-side SHA-256 hash of the device's session token (the token itself stays on the device). |
| App activity → **Other actions** (in-app gameplay activity) | Yes | No | Required | App functionality | Gameplay state and actions: missions run, fights, purchases with virtual currency, bank/income events, mob invites — stored as the player's saved game and recent activity log on the game server. |

Everything else in the Play taxonomy is **not collected** — declare "no"
for each: Location (approx/precise), Personal info → Name (no real name
is requested; the alias is declared as a User ID), Email address, Phone
number, Address, Race/ethnicity, Political/religious beliefs, Sexual
orientation, Other personal info; Financial info (all — no payments
exist); Health info; Messages (there is no chat or messaging of any
kind); Photos/Videos; Audio files; Files and docs; Calendar; Contacts;
App activity → App interactions (no analytics), In-app search history,
Installed apps, Other user-generated content (usernames are the account
identifier, declared under User IDs; there are no posts/uploads), Other
actions is the one "yes" above; Web browsing history; Device or other
IDs (none are collected).

### Account creation & deletion (Play asks these directly)
- **Account creation method:** the user picks a **username only** — no
  password, no email, no social sign-in, no external account. On creation
  the server issues a random session token that is stored on the device
  (only its SHA-256 hash is kept server-side) and authenticates every
  request; the username alone no longer opens the account, and a
  separate private recovery key (not the public recruit code) serves as
  the recovery credential for a new device. Play's
  closest questionnaire option is "username and password"; there is no
  password, so note the device-token + recovery-code reality in any
  free-text field and in the privacy policy.
- **Can users create an account without... / is an account required?**
  An account (username) is required to play; there is no guest mode and
  no personal data beyond the username is requested.
- **Deletion path (implemented):** in the app, **Mob tab → Danger Zone →
  Delete Account**; the player confirms by entering their private
  recovery key and the server deletes the account immediately via
  `DELETE /api/user/:id`, which accepts **either** the account's
  recovery key (the confirmation credential — a wrong key, or the
  public recruit code, gets a 403 and nothing is deleted) **or** the
  signed-in device's valid session token.
  Deletion removes the account row and scrubs the player from
  every other player's mob list. Fallbacks: a public web page
  (`metadata/delete-account.html`, "Delete Your iSyndicate Account")
  describing the in-app steps plus an email request path — email
  **[DEVELOPER EMAIL]** with username + recovery key and the account is
  deleted within 30 days. Both paths are stated in the privacy policy.

> ✅ **Deletion requirements — code side done, one hosting step left:**
> Google Play requires **both** an in-app account deletion option **and**
> a web-based deletion link (the URL entered in the Data Safety "data
> deletion" field); Apple Guideline 5.1.1(v) likewise expects in-app
> account deletion. Both now exist in code: the in-app button + endpoint
> above, and `metadata/delete-account.html`. The only remaining step is
> the owner's: host `delete-account.html` next to the hosted privacy
> policy and paste its URL into Play Console (Data Safety deletion field)
> and the store listings. The email process remains as the fallback answer
> in review notes.

### Multiplayer visibility note
Other players seeing your username, level, and mob size inside the game
is first-party app functionality (user-to-user interaction within the
service), **not** "sharing data with third parties" in the Data Safety
sense — answer "shared: no" and don't overthink it. It is disclosed in
the privacy policy.

### Other Play declarations that pair with this section
- **Ads:** contains no ads.
- **In-app purchases:** none.
- **Target audience:** adults (18+); not designed for children.
- **Government/other category declarations:** none apply.
