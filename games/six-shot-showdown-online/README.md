# Six-Shot Showdown: online part

The game itself is in `../six-shot-showdown/`. This folder holds what the website needs around it:

- `netlify/functions/room.mts` gives out room codes for "Play with a friend" and introduces the two devices to each other. After that they talk directly, so matches cost nothing and nothing about them is stored. Room records hold only a code and connection details. Old ones are cleared the first time someone opens a room on a later day.
- `netlify.toml` and `package.json` are the site settings.

To publish: copy `../six-shot-showdown/` to a folder called `public` in here, then deploy this folder to the `six-shot-showdown` site.
