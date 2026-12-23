# آوازِ بریل · Awaaz-e-Braille

An Android app that **reads embossed Urdu Braille aloud and teaches it**. It works without internet, has no login and no ads, and photos never leave the phone. It is made for blind children learning Urdu Braille and for the sighted parents and teachers who help them.

## What it does

| | |
|---|---|
| **Read** | Point the camera at a page. The app says where to move the phone, takes the photo by itself, and reads the page in Urdu line by line. Tilted, sideways and upside-down pages are straightened, and a button turns the page by hand if needed. |
| **Check** | Unclear cells are marked. Tap a word to hear it, tap a cell to fix its dots, or edit the text. |
| **Learn** | 12 lessons cover all 40 letters: hear the letter and its dots, find it, then write it. Each dot has its own sound. |
| **Practise** | A quiz with no time limit shows points after every answer and asks missed letters more often. The 6-dot keyboard writes dot by dot, or a whole letter with one slide of the finger. |
| **Play** | First letter, build the word, and matching pairs, with badges to collect. |
| **Camera cards** | Show a card with one embossed letter and the app says "یہ حرف ب ہے". |
| **Keep and share** | Saved pages, share as text or as a sound file, and a progress report for parents and teachers that can be shared or saved on the phone. |

Urdu and English screens, six colour themes (dark, light, sand, sky, forest and strong contrast), larger text, and a spoken guide for use without looking.

## Install

1. Open the repository's **Actions** tab, then the newest green run of *Test and build APK*, and download **Awaaz-e-Braille-APK**. You need to be signed in to GitHub.
2. Unzip it, copy `Awaaz-e-Braille.apk` to the phone, open it, and allow installing from this source.

It needs Android 8 or newer. Pushing a tag such as `v1.0` puts the APK on the Releases page, where no sign-in is needed.

## How well it reads

Measured by the automatic tests on our own hand-checked photos. "Correct" means characters that match the real text.

| Photos | Correct |
|---|---|
| Grade 1 alphabet sheet, 10 photos | **99.9 %** on average, worst photo 98.7 % |
| The same photos turned 14°, 90° and 180° | 99.7 %, 99.7 %, 99.9 % on average; worst photo 97.5 % |
| NBF book title page, 3 photos | 97.2 % on average, worst photo 95.5 % |

These are few photos of two sheets, so treat them as a good start and not as proof for every book.

**Known limits**

- **Grade 2 is a trial.** It produces sensible sentences on our sample letter, but no one has checked it word by word, so we give no number.
- Pages with a decorative Braille frame read worse (about 74–82 % on our one example).
- Pages embossed on both sides are not supported.
- A card with one cell can fit several letters (dots 1-2 look like dots 2-3). The app then names all of them. A full cell ⠿ before the letter makes it exact.
- The built-in voice is computer-made. Any sound can be replaced by a real recording: put an MP3 with the same name in `app/www/audio/`.

**Not tested yet:** with blind children, with teachers, or on a range of real phones with TalkBack. This matters more than any number above; see [the test plan](docs/TESTING_WITH_PEOPLE.md).

## For the team

```
app/www/            the app: screens, lessons, sounds, reader (js/engine)
app/android/        the Android part: voice, sharing, Back button
app/tests/          tests of the app; app/tools/ makes sounds, icons and test data
src/                the Python reader, which the app's reader must match exactly
dataset/            photos and the correct text
mobile/server.py    serves the same app as a web app (the first web version is at /classic)
app.py              the earlier demo, kept for reference
```

**Run it in a browser** (Node 24):

```
cd app
npm install
npm start
```

**Put it on a local network** as a web app, for phones on the same Wi-Fi (the browser allows the camera only on `localhost` or HTTPS; choosing a photo works everywhere):

```
pip install -r requirements.txt
python mobile/server.py
```

**Build the APK yourself** (also needs JDK 21 and the Android SDK):

```
cd app
npm install
npm run voice
npm run apk
```

**Run the tests:**

```
pip install -r requirements.txt
python -m pytest
python app/tools/dump_reference.py ref
cd app
REF_DIR=../ref npm test
```

After changing the letter tables in `src/mapping`, run `python scripts/export_app_data.py`. After changing a spoken sentence, run `node app/tools/list_phrases.mjs` and `python app/tools/make_audio.py`; the tests say so if you forget.

**Before a public release**, make your own signing key and add `KEYSTORE_B64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` and `KEY_PASSWORD` under Settings > Secrets > Actions. Without them builds use the test key in this repository, which anyone can use. Keep your key safe: updates must be signed with the same one.

## Wording for posters and reports

Safe to say: *"We found no other app that combines camera reading of embossed Urdu Braille, Urdu speech, and Urdu Braille lessons with a quiz."* Do not say "the only app with learning" or give an accuracy without naming the photos it was measured on.

Third-party parts and their licences: [THIRD_PARTY.md](THIRD_PARTY.md).
