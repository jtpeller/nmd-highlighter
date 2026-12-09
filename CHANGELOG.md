# Change Log

This doc details the changes to the NMD Highlighter.

Mostly based on [Keep a Changelog](http://keepachangelog.com/) for structure and concepts.

## [0.3.0] - 2026.12.08

### Added in [0.3.0]

- Added 52 new icons!
  - Nearly all icons are now sourced from: <https://lucide.dev/icons/>
  - Exceptions: bug, bug2, git, and lightning.
- Monthly template generator now uses week number as a subtitle rather than a hyper generic (and useless) "Notes" block.
- You can now easily drag or reorder rules right from the Rule Gallery, allowing quick changes to your rule priority order.

### Changed in [0.3.0]

- All other icons (excepted the aformented excluded ones) have been aligned to match styling.
- Optimized the code to better handle the utilities, rules, etc.
  - Extracted monthly template generation logic to another file, while the configuration step remains in the main extension code.

### Fixed in [0.3.0]

- Bold, italic, strikethrough, code, and links all stand out much better than before.
- Markdown preview looks better now too.

## [0.2.0] - 2026.05.30

### Added in [0.2.0]

- Light/Dark/High-Contrast color definitions.
  - This extension is now theme aware, which means you can control the colors for any theme type you use.
- Low-contrast color warnings
  - The extension will notify you when an extension does not hit a threshold.
  - Don't worry, you can disable this warning via a per-rule flag (ignoreContrast) or a global configuration setting!

### Changed in [0.2.0]

- Icon gallery overhauled into the Rule Gallery. The Rule Gallery features:
  - The ability to edit your active configuration directly from the gallery.
  - The ability to create new rules.
  - Clicking on an icon will open a larger preview.
- Consolidated the rules definitions into a single, larger list of objects.
  - No more hunting for your rules in your settings.json! It's now clean and all in one simple rule.
  - This now allows you to create a rule in one singular object for all your needs!
- No more default rules!
  - This keeps it clean and allows returning to a clear state.
  - It also means if you don't like the hardcoded default rules, you don't have to painstakingly disable them.
- Matches must be exact and whole-word.
  - This allows explicity and fine-grained control.
  - No more "FIXES" matching to a keyword "FIX", for instance.
- Matches has been overhauled as well, so if you wanted to utilize "//" as a comment, it no longer matches to URLs.
- Many descriptions clarified for easier configuration.
- The CSS used for the Markdown Preview is minified, for that extra optimization.
- No longer bundle the README images (they are fetched from the GIT repo instead!)

## [0.1.0] - 2026.05.27

Beta release!

### Added in [0.1.0]

- Added 17 new icons!
- Added a new Icon Gallery command, which allows you to see your current configuration and all icons available in a nice webview!

### Changed in [0.1.0]

- Fix the `//` keyword from matching with URLs (it only required a space!).
- Improved descriptions for all icons (new and old).
- Command titles are less redundant.
- Updated README.
- Fixed potential errors and improved stability.

## [0.0.10] - 2026.05.20

### Changed in [0.0.10]

- Fix file size issues by excluding WIP code.

## [0.0.9] - 2026.05.20

### Changed in [0.0.9]

- Fix the README.

## [0.0.8] - 2026.05.20

### Added in [0.0.8]

- New Command: Insert Right Arrow
  - Useful for flow diagrams, processes, etc.
- New Command: Insert Definition
  - Inserts a snippet.
  - LaTeX definition. It is controlled by a new configuration item!
- New Command: Git Symbol

## [0.0.7] - 2026.04.02

### Added in [0.0.7]

- New Icon: Person
  - Very useful for meetings.
- New Icon: Left Arrow
  - Very useful to highlight Out-Of-Office or PTO.

### Changed in [0.0.7]

- NMD-lines are shorter, so they don't take as much space and look as strange.
- PATCH: NMD-lines can now adequately display `code`, _italics_, **bold**, etc.
- Improved shut down and settings load to be a bit faster (_allegedly_).

## [0.0.6] - 2026.03.29

### Changed in [0.0.6]

- Adjusted the Markdown Preview look & feel, so it was more list-like and minimalist.

## [0.0.5] - 2026.03.22

- Typo fixes.
- Documentation updates.
- New keyword for Issue category.

### Added in [0.0.5]

- Added "CRITICAL" to the Issue category.

### Changed in [0.0.5]

- Fixed typos here and there.
- Updated README.md

## [0.0.4] - 2026.03.21

- New Markdown Preview.
- Refinements across the extension code.
- New commands!
- New keywords!

### Added in [0.0.4]

- VSCode Command (`Ctrl + Shift + T`) to add the timestamp and the category type in a format: `[HH:MM] ${KEYWORD}:`
- VSCode Command to generate an entire month of notes. It is very customizeable:
  - Can pick a particular month to generate.
  - Can choose to include or exclude weekends (Saturday & Sunday).
  - Can control the order of days (31st counting down or 1st counting up).
  - Can control the first day of the week (e.g., Monday or Sunday).
- New keyword category: Comment. This is great for things like Notes, Comments, documentation; anything that's not super important but enough to write down.
- Markdown preview, which enables visualizing the keywords and notes you take in VSCode's Markdown Preview.

## [0.0.3] - 2026.03.21

- Massive overhaul of extension.

### Added in [0.0.3]

- Settings, which are now configurable within the VSCode Settings GUI (mostly, some are not supported and must be edited inside the `settings.json` file.)
- New keywords, which allow more flexibility.
- Support for background color specification instead of hard-coding it.
- For each 'rule', keywords, foreground color, background color, icon size, and more are all configureable at various VSCode levels.
- A few optimizations of the code to make it a tiny bit faster (probably).

## [0.0.2] - 2026.03.18

- Fix repo link.
- Compressed extension size.

## [0.0.1] - 2026.03.18

- Initial release.

### Added in [0.0.1]

- Initial Extension setup, with 6 keywords: ISSUE, BUG, TASK, FIX, DONE, and VERIFIED.
