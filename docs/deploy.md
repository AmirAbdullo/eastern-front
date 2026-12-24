# Going online

The site goes to Firebase Hosting. The project has everything except the name of your Firebase site.

## Once

1. Make a project at https://console.firebase.google.com. Its ID becomes the address: `<project-id>.web.app`.
2. Sign in and connect this folder to it. This writes `.firebaserc`.

   ```powershell
   firebase login
   ```

   ```powershell
   firebase use <project-id> --alias default
   ```

   ```powershell
   firebase target:apply hosting main <project-id>
   ```

   The last one takes the name of the hosting *site*. For a new project that is the project ID. For an extra site in a project you already have, first run `firebase hosting:sites:create <site>` and use that name.
3. Put the address in `siteUrl` in `data/settings.json`, with `https://` in front and `/` at the end. Link previews and the sitemap need it.

## Every time

```powershell
npm run deploy
```

It checks, tests and builds first, and stops if anything fails. Then open the live address, play a turn, reload, and try it once in airplane mode.

To check that the security headers arrived:

```powershell
curl.exe -sI https://<project-id>.web.app/
```

`Content-Security-Policy` and `Cache-Control: no-cache` should be in the answer.

## Statistics, if you want them

1. Make a Google Analytics property with a web stream. Its measurement ID starts with `G-`.
2. In the stream's enhanced measurement settings, turn off page views based on browser history. The game sends its own, so they would count twice.
3. In `data/settings.json` set `analyticsId` and `enableAnalytics: true`, then deploy. Players are asked before anything is counted.
