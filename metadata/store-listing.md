# iSyndicate — Store Listings (Apple App Store + Google Play)

Canonical, complete listing copy for both stores. Supersedes the earlier
draft in `metadata/app-store-listing.md` (kept for history; this file adds
Google Play copy, support/privacy placeholders, and a full screenshot
shot-list). Privacy questionnaire answers live in `metadata/data-safety.md`;
the public policy text lives in `metadata/privacy-policy.md` /
`metadata/privacy-policy.html`.

> **Placeholders to fill before submitting (the only external bits left):**
> - `[DEVELOPER EMAIL]` — support + privacy contact inbox
> - `[PRIVACY POLICY URL]` — public URL hosting `privacy-policy.html`
> - `[DELETE ACCOUNT URL]` — public URL hosting `delete-account.html`
>   (host it next to the privacy policy; Google Play's Data Safety section
>   requires this link)
> - `[SUPPORT URL]` — can be the same page as the privacy policy, or a
>   simple support page that includes `[DEVELOPER EMAIL]`

---

## Shared facts

- **App name / title:** iSyndicate
- **Bundle ID / application ID:** com.isyndicate.game (both platforms)
- **Category:** Games → **Strategy** (primary). Secondary (Apple):
  Games → Role Playing. On Google Play, Strategy and Role Playing are
  alternative single picks — Strategy fits best (empire/income management);
  Role Playing is the fallback if Strategy review pushes back.
- **Price:** Free. No in-app purchases, no ads, no subscriptions.
- **Support email:** [DEVELOPER EMAIL]
- **Support URL:** [SUPPORT URL]
- **Privacy policy URL:** [PRIVACY POLICY URL]

## Age rating — expect 17+ on both stores

Answer both questionnaires honestly; the expected outcome is **17+**
(Apple) / **Mature 17+** (Google Play via IARC).

Reasoning, item by item:

- **Cartoon / fantasy violence: frequent.** The Fight tab is the core loop:
  you attack rival mobsters, steal their virtual cash, and take cartoon
  damage. No gore, no realistic injury, text-and-numbers presentation.
- **Crime / mature themes: throughout.** The game is about building a
  criminal empire — missions include muggings, robberies, extortion,
  bribery, hijacking, and money laundering; you buy weapons (pistols,
  shotguns, assault rifles) and armor. This theme alone puts the game in
  17+ territory on both stores.
- **Simulated gambling: NO.** There is no wagering mechanic anywhere in
  the game — nothing is staked on a chance outcome. Two things that might
  *look* like gambling to a reviewer, and why they aren't:
  - The **"Underground Casino"** is a *real-estate property*: you buy it
    with virtual cash and it pays fixed virtual income over time, exactly
    like the Pawn Shop or Speakeasy Bar. You never bet in it.
  - The **"Launder Money via Casino"** mission is a job on the missions
    list: spend energy, receive a reward. No stake, no loss, no odds.
  Mission rewards and fight outcomes involve randomness, but the player
  never risks losing currency on them. Answer "no" to gambling questions
  on both questionnaires, and be ready to explain the casino item to a
  reviewer in exactly these terms (see Review notes below).
- **Real-money gambling: NO.** No purchases exist at all.
- **Alcohol/tobacco/drugs references:** a "Speakeasy Bar" property (name
  only, income item). No use/consumption depicted.
- **User interaction (Play/IARC asks):** yes — players see each other's
  self-chosen usernames, levels, and mob sizes; they fight each other and
  exchange recruit codes. There is **no chat, no messaging, no voice**, and
  no way to send free text to another player, which keeps interaction risk
  low. Usernames are player-chosen (unmoderated) — disclose that where
  asked.
- **Unrestricted web access:** no. **Loot boxes:** no. **Horror:** no.

---

## Apple App Store

### Name (30 chars max)
```
iSyndicate
```

### Subtitle (30 chars max) — 23 chars
```
Build your crime empire
```

### Promotional text (170 chars max, editable without review)
```
New syndicates rise daily. Run jobs, rob rivals, buy up the city block by block — and recruit real players to grow your mob. Your empire pays you every minute.
```

### Description
```
Build your criminal empire from the streets up.

Start with a crowbar and $500. Run missions to stack cash and XP, gear up
with weapons, armor, and getaway vehicles, and buy real estate that pays
you income every minute — even the deed to an underground casino. Then
take the fight online: rob rival mobsters in PvP battles and grow your
mob by recruiting real players with your recruit code.

• 8 story missions across 3 syndicate tiers — from mugging tourists to
  raiding rival safehouses
• Real-time PvP fight arena: attack rivals and steal their unbanked cash
• Equipment shop: pistols, shotguns, tommy guns, kevlar, armored limos
• Real-estate empire: tenements, pawn shops, speakeasies, and a casino —
  each paying steady hourly-style income against your gear upkeep
• Mob system: every recruit multiplies your battle power. Share your
  recruit code, build the biggest family on the server
• Bank vault with deposit protection, and an underground hospital when
  a fight goes wrong

Your energy, stamina, and health regenerate over time — check in often,
collect your income, and stay dangerous.

No ads. No purchases. No tracking. Just you, your mob, and the city.
```

### Keywords (100 chars max, comma-separated, no spaces) — 85 chars
```
mafia,mobster,crime,syndicate,gangster,rpg,strategy,empire,underworld,pvp,multiplayer
```

### Other App Store Connect fields
- **Primary category:** Games → Strategy
- **Secondary category:** Games → Role Playing
- **Age rating:** expect 17+ (see reasoning above)
- **Privacy nutrition label:** see `metadata/data-safety.md`
- **Privacy policy URL:** [PRIVACY POLICY URL]
- **Support URL:** [SUPPORT URL]
- **Marketing URL:** optional — leave blank or reuse [SUPPORT URL]

### Review notes (paste into App Store Connect)
```
Test account: no credentials needed. On the login screen, type any
NEW username (e.g. "ReviewBoss") and tap "Enter Underworld" — an account
is created instantly and this device is signed in. Accounts are
password-free by design: no password, email, or sign-up form exists.
Instead, the server issues a device session token at account creation;
a username by itself no longer opens an existing account. If you enter
an EXISTING username on a second device, the app asks for that
account's private recovery key (shown in its Mob tab, in the red
"Recovery Key" card) — the key is the account's credential, and
entering it signs the new device in and the old one out. Note the Mob
tab shows two different codes: the gold RECRUIT code is public and
only adds players to a mob — it cannot access an account; the
RECOVERY KEY is the private credential. They are not interchangeable.

All gameplay (missions, PvP fights, shop, real estate, bank, hospital,
mob invites) is fully functional against our live game server. Three
seeded AI rivals (Don_Corleone, Scarface_Tony, Soprano_Tony) appear in
the Fight tab so combat can be tested immediately.

Notes on content: the "Underground Casino" is an income-producing
real-estate item, not a gambling feature — there is no wagering, betting,
or real-money play anywhere in the app, and there are no in-app
purchases. All currency is virtual and earned through gameplay only.

Account deletion: in the app, open the Mob tab, scroll to "Danger Zone",
and tap "Delete Account". Enter the account's recovery key (shown in
the Mob tab) to confirm — the endpoint also accepts the signed-in
device's session token, and a wrong key (or the public recruit code)
deletes nothing. Deletion is
immediate: the account and all of its gameplay data are removed from our
server, and the player is removed from other players' mob lists. A web
deletion-request page with an email fallback is also available at
[DELETE ACCOUNT URL].
```

---

## Google Play

### App name (30 chars max)
```
iSyndicate
```

### Short description (80 chars max) — 79 chars
```
Build a mob empire: run missions, fight rival players, buy turf, recruit a mob.
```

### Full description (4,000 chars max)
```
Build your criminal empire from the streets up.

Start with a crowbar and $500. Run missions to stack cash and XP, gear up
with weapons, armor, and getaway vehicles, and buy real estate that pays
you income every minute — even the deed to an underground casino. Then
take the fight online: rob rival mobsters in PvP battles and grow your
mob by recruiting real players with your recruit code.

FEATURES
• 8 story missions across 3 syndicate tiers — from mugging tourists to
  raiding rival safehouses
• Real-time PvP fight arena: attack rivals and steal their unbanked cash
• Equipment shop: pistols, shotguns, tommy guns, kevlar, armored limos
• Real-estate empire: tenements, pawn shops, speakeasies, and a casino —
  each paying steady income against your gear upkeep
• Mob system: every recruit multiplies your battle power. Share your
  recruit code, build the biggest family on the server
• Bank vault with deposit protection, and an underground hospital when
  a fight goes wrong

Your energy, stamina, and health regenerate over time — check in often,
collect your income, and stay dangerous.

No ads. No purchases. No tracking. Just you, your mob, and the city.

iSyndicate is a fictional crime game. All characters, cash, and casinos
are virtual — no real-money gambling or purchases of any kind.
```

### Other Play Console fields
- **Category:** Games → Strategy (tags: Role Playing, Multiplayer)
- **Content rating:** complete the IARC questionnaire — expect
  **Mature 17+** (see reasoning above)
- **Target audience:** 18+ (aligns with the 17+ rating; do not declare
  children as a target audience)
- **Data safety section:** see `metadata/data-safety.md`
- **Privacy policy URL:** [PRIVACY POLICY URL]
- **Account deletion URL (Data Safety):** [DELETE ACCOUNT URL] — the
  hosted `delete-account.html` page: in-app deletion steps (Mob tab →
  Danger Zone → Delete Account, confirmed with the recovery key) plus an
  email request fallback
- **Support email:** [DEVELOPER EMAIL]
- **Ads declaration:** Contains no ads
- **In-app purchases declaration:** None

---

## Screenshot shot-list

The client has exactly five tabs plus a login screen and a persistent
stats header — name shots after the real screens. Capture in this order
(the header bar with username/level/cash and the energy/stamina/health
meters is visible in every in-game shot, which is good — it shows the
profile at a glance).

1. **Login screen** — "iSyndicate / Underworld Syndicate Empire" with the
   Mobster Alias field. Shows how simple account creation is.
2. **Jobs tab (Syndicate Missions)** — *the* hero shot. Mission list with
   a few tiers visible and a "Do Job" button enabled; ideally right after
   a completed mission so the success toast ("Mission Complete! +$…")
   shows.
3. **Fight tab (Rival Mobsters)** — list of rival players with levels,
   mob sizes, and Attack buttons; seeded rivals are fine. Best shot:
   immediately after a victory toast ("VICTORY! Stole $…").
4. **Shop tab — Weapons & Armor section** — equipment list with owned
   counts and Buy buttons (crowbar → assault rifle range visible).
5. **Shop tab — Real Estate (Income) section** (scroll down in the same
   tab) — Tenement, Pawn Shop, Speakeasy Bar, Underground Casino with
   per-minute income. This is the "empire income" shot.
6. **Mob tab** — your gold recruit code card, the Recruit Mobster
   field, and the Battle Calculations Summary (mob size, attack/defense).
   This is the multiplayer/recruiting shot. (The red Recovery Key card
   is on the same tab — use a throwaway demo account for screenshots,
   since that key is a real credential.)
7. **Vault tab** — First National Vault (bank) + Underground Hospital +
   Activity Log with a few entries (income collected, a fight result).
   Optional but strong: it shows depth.

**No hitlist screenshot** — there is no hitlist/bounty feature or screen
in the current build, so don't promise one in copy or art.

Sizes: Apple needs 6.9"/6.7" iPhone (and 6.5" if supporting older layout)
plus 12.9"/13" iPad only if the iPad build is enabled. Play needs a
minimum of 2 phone screenshots (up to 8) plus a 1024×500 feature graphic
— reuse shot 2 or 3 as the base for the feature graphic. Capture on a
real device or the TestFlight/production build with a leveled-up account
so tiers, rivals, and owned property look alive — seed a demo account
first rather than screenshotting a fresh level-1 profile.
