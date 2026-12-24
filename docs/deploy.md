# The live site

The game is on GitHub Pages: https://amirabdullo.github.io/eastern-front/

The code is at https://github.com/AmirAbdullo/eastern-front. Both are public and free.

## Publish a change

Commit it, then push:

```powershell
git push
```

GitHub then checks, tests, builds and publishes the game (`.github/workflows/publish.yml`), which takes a minute or two. If a test fails, nothing is published and the old version stays online. The runs are listed at https://github.com/AmirAbdullo/eastern-front/actions.

Browsers may keep the old page for up to 10 minutes. Players who have been there before see a dot on the menu button and choose "Update" themselves, so nobody loses a turn.

After a change to the map, the rules or the save format, check that campaigns saved before it still open.

## Go back to an older version

Undo the commit with a new one, then push:

```powershell
git revert <commit>
```

## Move to another address

Change `siteUrl` in `data/settings.json`, with `/` at the end. Link previews and the sitemap use it. For another folder, also change `id` in `vite.config.ts`. Saved campaigns stay with the old address, so players need to save theirs to a file first.

## Security headers

GitHub Pages cannot send its own headers, so the build puts the security policy into the page. The list is in `firebase.json`, which also works for Firebase Hosting if the game ever moves there: `firebase use <project-id>`, `firebase target:apply hosting main <site>`, `npm run build`, then `firebase deploy --only hosting:main`.

## Statistics, if you want them

1. Make a Google Analytics property with a web stream. Its measurement ID starts with `G-`.
2. In the stream's enhanced measurement settings, turn off page views based on browser history. The game sends its own, so they would count twice.
3. In `data/settings.json` set `analyticsId` and `enableAnalytics: true`, then push. Players are asked before anything is counted.
