# GitTok

> Find your next favorite open-source project one swipe at a time.

GitTok is a React Native app for exploring GitHub repositories in a full-screen,
vertical feed. Each card brings together the project summary, language, stars,
forks, topics, and a README preview—so you can get a feel for a project without
leaving the feed. Star interesting repos, share them, tune the feed, and keep
scrolling.

![GitTok app preview](gittok-preview.svg)

*Illustrated preview of the app interface; repository details in the mock card
are sample content, not a live repository.*

## Features

- **Swipeable discovery feed:** browse one repository card at a time.
- **README previews:** load the beginning of a project's README from GitHub.
- **Useful project context:** see description, language, star/fork counts, and
	topic tags together.
- **Filters:** narrow discovery by topic, language, or star range. Topic search
	uses GitHub's public repository search API.
- **Taste test and local personalization:** optionally keep or skip a short
	set of projects; stars and browsing signals gently influence later picks.
- **Saved state:** preferences, stars, and seen projects persist on the device
	with AsyncStorage.
- **Share and open:** share a project or open its GitHub page.
- **iOS, Android, and web:** built with Expo and React Native; the web target is
	provided by React Native Web.

## Run it

Requirements: Node.js (LTS) and npm. Install packages and start Expo:

```bash
npm install
npm start
```

Then scan the terminal QR code with Expo Go, or press `a`/`i` to launch an
available Android/iOS simulator. Target-specific commands are also available:

```bash
npm run android
npm run ios
npm run web
npm run build:web
```

The web preview runs locally in your browser. GitHub search and README previews
need a network connection; the bundled repository snapshot still supports
offline browsing.

## Deploy the web version to Vercel

The Expo web build is a static site, so it does not need a GitHub API token or a
server to run. The included Vercel configuration builds the site into `dist/`.
Import the GitHub repository in Vercel and deploy with the detected settings, or
use the Vercel CLI after signing in. The build command is `npm run build:web`
and the output directory is `dist`.

The current app calls GitHub directly from each visitor's device. Do **not** put
a GitHub personal access token in the React Native app or in `EXPO_PUBLIC_*`
variables; public client bundles cannot keep secrets. The existing token-based
Python data fetcher is an optional, separate legacy tool and is not required for
hosting.

For around 1,000 visitors, a static Vercel deployment should generally be
adequate for modest usage; actual capacity depends on repeat visits, feed
activity, and Vercel's current plan limits. The Hobby plan currently lists 100
GB of monthly Fast Data Transfer as a typical included allowance. GitHub API
rate limits are separate: topic searches and refreshes can be throttled, while
the bundled feed and README/avatar requests do not require your token. Check
[Vercel's current fair-use limits](https://vercel.com/docs/limits/fair-use-guidelines)
before a high-traffic or commercial launch.

## Images and bundled data

- `docs/assets/gittok-preview.svg` is the original, lightweight project-preview
	illustration used above. It is not a screenshot and adds no image-library
	dependency to the app.
- Repository profile pictures are loaded from the avatar URLs in the bundled
	snapshot (or from GitHub's API results). They are remote GitHub-hosted images,
	not photos packaged in the app.
- The app's bundled JSON snapshot is kept at the compatibility path
	`flutter_app/assets/data/`: `repos.json` for the offline feed,
	`featured_repos.json` for featured cards, `topics.json` for topic filters,
	and `taste_deck.json` for the optional taste test. The React Native app reads
	these JSON assets directly; Flutter is not part of the Expo runtime.
- `flutter_app/assets/fonts/` and the Flutter platform artwork belong to the
	retained Flutter reference app. The React Native app does not load those font
	or launcher-image files.

The snapshot contains roughly 964 repositories, 42 featured repositories, and
the curated topic and taste-test lists. Live GitHub requests are unauthenticated
and may be rate-limited; the snapshot is the offline fallback.

## Privacy and account behavior

Taste signals and starred IDs are stored locally on the device. GitTok does not
sign in to GitHub or modify a user's GitHub stars; the in-app star is a local
save. Network requests are made to GitHub for topic search, repository avatars,
and README previews. No analytics service is configured in this React Native
app.

## Project layout

| Path | Purpose |
| --- | --- |
| `App.tsx` | React Native screens, feed, filters, state, and GitHub requests |
| `app.json` | Expo app identity and iOS, Android, and web configuration |
| `gittok-preview.svg` | README preview artwork |
| `repos.json`, `featured_repos.json`, `topics.json`, `taste_deck.json` | Bundled JSON datasets used by the React Native app |
| Local migration workspace | The old Flutter source is kept locally as a reference; it is not part of this Expo app or required at runtime |
| `server.js`, `fetch.py` | Older Express/data-generation tooling; not needed to run the mobile app |

## Legacy data-generation pipeline

The Python fetcher is separate from the React Native app. It writes the dataset
for the legacy Express site and needs GitHub and Groq credentials. Do not put
tokens in source files or commit `.env` files. See `requirements.txt` and
`fetch.py` if you specifically need to refresh that legacy dataset.
