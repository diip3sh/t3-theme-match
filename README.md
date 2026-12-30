# t3-theme-match

Local add-ons for [refurnish](https://github.com/maria-rcks/refurnish), an unofficial custom frontend for T3 Code on macOS.
Not affiliated with or endorsed by T3 Tools, Inc. or refurnish.

- **Theme colors**: the Blueprint mat, Dev artwork and controls take their color from the selected theme.
- **Notes**: a notes button and panel. Notes stay in the app's local storage; nothing is sent anywhere.
- **Stickies**: sticky notes on the new thread screen that you can drag, resize, tint and use as checklists.
- **Agent activity**: sidebar sections for Needs you, Final look, Working and Idle.

## Install

Needs the custom frontend in `~/.local/share/classic-frontend` (set `CLASSIC_FRONTEND_DIR` if yours is elsewhere).
Clone this repo somewhere it can stay, then run in it:

```sh
bash apply.sh           # add everything (safe to repeat)
bash apply.sh --auto    # also add it again by itself after each frontend update
bash apply.sh --remove  # take it out again
```

Turn parts off or on with `--notes off|on` (notes and stickies) and `--activity off|on`. Then reload T3 Code.

`apply.sh` puts the files inside the frontend's `index.html`. A custom frontend has full access to the desktop app, so read
the code before you install it. A larger T3 Code or refurnish update can break parts of this.

## Theme

`themes/moonlight.json` is a changed copy of the Moonlight theme. See [THIRD-PARTY.md](THIRD-PARTY.md).
