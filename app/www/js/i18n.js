// Every visible or spoken sentence, as [Urdu, English]. Keys starting with
// "say." are also spoken, and their Urdu is recorded in audio/.
export const STR = {
    "app.name": ["آوازِ بریل", "Awaaz-e-Braille"],
    "app.tag": ["بریل پڑھیں، سنیں، سیکھیں", "Read, hear and learn Braille"],
    "nav.scan": ["پڑھیں", "Read"], "nav.learn": ["سیکھیں", "Learn"], "nav.history": ["محفوظ", "Saved"], "nav.main": ["حصے", "Sections"],
    "back": ["واپس", "Back"], "close": ["بند کریں", "Close"], "cancel": ["منسوخ", "Cancel"], "next": ["آگے", "Next"], "listen": ["سنیں", "Listen"],
    "settings": ["ترتیبات", "Settings"], "yes": ["جی ہاں", "Yes"], "no": ["نہیں", "No"], "skip": ["چھوڑیں", "Skip"],

    "hero.title": ["بریل کو آواز دیں", "Give Braille a voice"],
    "hero.sub": ["کیمرہ بریل کاغذ پر رکھیں، ایپ اردو میں پڑھ کر سنائے گی۔", "Point the camera at a Braille page and hear it in Urdu."],
    "scan.camera": ["کیمرے سے پڑھیں", "Read with camera"], "scan.camera.sub": ["ایپ بول کر رہنمائی کرے گی", "The app talks you through it"],
    "scan.gallery": ["گیلری سے تصویر", "Photo from gallery"], "scan.phonecam": ["فون کا کیمرہ", "Phone's own camera"],
    "scan.samples": ["نمونے کا صفحہ آزمائیں", "Try a sample page"],
    "scan.grade": ["بریل کی قسم", "Braille grade"], "scan.g1": ["درجہ ۱", "Grade 1"], "scan.g1.sub": ["حرف بہ حرف", "letter by letter"],
    "scan.g2": ["درجہ ۲", "Grade 2"], "scan.g2.sub": ["مخففات · آزمائشی", "contracted · trial"],
    "scan.autospeak": ["خود پڑھ کر سنائے", "Read aloud at once"],
    "scan.tips": ["اچھی تصویر کے لیے", "For a good photo"],
    "tip.light": ["روشنی ایک طرف سے آئے، تاکہ نقطوں کا سایہ بنے۔", "Light from one side, so the dots cast shadows."],
    "tip.flat": ["کاغذ میز پر سیدھا رکھیں اور فون اس کے اوپر۔", "Lay the page flat and hold the phone above it."],
    "tip.turn": ["صفحہ ٹیڑھا یا الٹا ہو تو ایپ خود سیدھا کر لے گی۔", "A tilted or upside-down page is straightened for you."],
    "sample.alphabet": ["حروفِ تہجی", "Alphabet sheet"], "sample.title": ["کتاب کا سرورق", "Book title page"], "sample.g2": ["درجہ ۲ کا خط", "Grade 2 letter"],

    "work.title": ["پڑھا جا رہا ہے…", "Reading…"], "work.look": ["نقطے ڈھونڈے جا رہے ہیں", "Finding dots"], "work.slow": ["بڑی یا ٹیڑھی تصویر میں چند سیکنڈ لگتے ہیں۔", "Large or tilted photos take a few seconds."],
    "res.new": ["نیا صفحہ", "New page"], "res.turn": ["↻ صفحہ گھمائیں", "↻ Turn page"], "res.photo": ["تصویر", "Photo"], "res.boxes": ["خانے دکھائیں", "Show cells"], "res.zoom": ["تصویر بڑی کریں", "Enlarge photo"],
    "res.text": ["اردو متن", "Urdu text"], "res.braille": ["بریل", "Braille"], "res.view": ["دکھائیں", "View"], "res.edit": ["متن درست کریں", "Correct the text"],
    "res.save": ["محفوظ کریں", "Save"], "res.taphint": ["کسی لفظ کو چھوئیں اور سنیں۔", "Tap a word to hear it."], "res.photohint": ["تصویر میں کسی خانے کو چھوئیں۔", "Tap a cell in the photo."],
    "res.lines": ["سطریں", "lines"], "res.cells": ["خانے", "cells"], "res.unclear": ["غیر واضح · دیکھیں", "unclear · check"], "res.allclear": ["سب خانے واضح", "all cells clear"],
    "res.turned": ["صفحہ سیدھا کیا گیا", "page straightened"], "res.line": ["سطر {n}", "Line {n}"],
    "res.play": ["پڑھ کر سنائیں", "Read aloud"], "res.stop": ["روکیں", "Stop"], "res.prev": ["پچھلی سطر", "Previous line"], "res.nextline": ["اگلی سطر", "Next line"],
    "res.speed": ["رفتار", "Speed"], "res.copy": ["کاپی", "Copy"], "res.share": ["بھیجیں", "Share"], "res.audio": ["آواز بھیجیں", "Share audio"], "res.txt": ["فون میں محفوظ", "Save to device"],
    "res.copied": ["متن کاپی ہو گیا", "Text copied"], "res.corrected": ["متن درست ہو گیا", "Text corrected"], "res.edited": ["درست شدہ", "edited"],
    "res.nobraille": ["متن بدلنے کے بعد بریل نہیں دکھائی جا سکتی۔", "The Braille view is not available after editing the text."],
    "res.nophoto": ["تصویر محفوظ نہیں۔", "No photo saved."], "res.guess": ["یہ پڑھائی مشکوک ہے۔ بہتر روشنی میں دوبارہ تصویر لیں۔", "This reading is doubtful. Try again in better light."],
    "cell.pos": ["سطر {l}، خانہ {c} از {n}", "Line {l}, cell {c} of {n}"], "cell.prev": ["پچھلا خانہ", "Previous cell"], "cell.next": ["اگلا خانہ", "Next cell"],
    "cell.hear": ["یہ خانہ سنیں", "Hear this cell"], "cell.fix": ["نقطے درست کریں", "Fix the dots"], "cell.fixdone": ["ہو گیا", "Done"], "cell.fixhint": ["جو نقطہ غلط ہے اسے چھوئیں۔", "Tap any dot that is wrong."],
    "cell.unknown": ["معلوم حرف نہیں", "not a known letter"], "cell.number": ["گنتی کا نشان", "number sign"], "cell.silent": ["خاموش نشان", "silent mark"], "cell.part": ["پچھلے نشان کا حصہ", "part of the sign before"],
    "zoom.in": ["بڑا کریں", "Zoom in"], "zoom.out": ["چھوٹا کریں", "Zoom out"],

    "cam.title": ["کیمرہ", "Camera"], "cam.shoot": ["تصویر لیں", "Take photo"], "cam.torch": ["ٹارچ", "Torch"], "cam.auto": ["خودکار", "Auto"], "cam.denied": ["کیمرے کی اجازت نہیں ملی۔ فون کی ترتیبات میں اجازت دیں، یا گیلری سے تصویر چنیں۔", "No camera permission. Allow it in the phone settings, or pick a photo from the gallery."],
    "cam.settings": ["کیمرے کی اجازت نہیں ملی۔ کیا فون کی ترتیبات کھولیں؟", "No camera permission. Open the phone settings?"],
    "cam.none": ["کیمرہ نہیں کھلا۔ گیلری سے تصویر چنیں۔", "The camera did not open. Pick a photo from the gallery."],
    "say.cam.start": ["فون کو کاغذ کے اوپر رکھیں۔", "Hold the phone above the page."],
    "say.cam.cardstart": ["کارڈ کیمرے کے سامنے لائیں۔", "Bring a card in front of the camera."],
    "say.cam.dark": ["روشنی کم ہے۔", "It is too dark."],
    "say.cam.torch": ["ٹارچ جلا دی گئی ہے۔", "The torch is on."],
    "say.cam.none": ["بریل نظر نہیں آ رہی۔", "I cannot see Braille."],
    "say.cam.closer": ["فون قریب لائیں۔", "Move closer."],
    "say.cam.farther": ["فون تھوڑا اوپر اٹھائیں۔", "Lift the phone a little."],
    "say.cam.left": ["فون بائیں طرف کریں۔", "Move left."],
    "say.cam.right": ["فون دائیں طرف کریں۔", "Move right."],
    "say.cam.up": ["فون آگے کی طرف کریں۔", "Move forward, away from you."],
    "say.cam.down": ["فون اپنی طرف کریں۔", "Move towards you."],
    "say.cam.unclear": ["نقطے صاف نہیں۔ روشنی ایک طرف سے آنے دیں۔", "The dots are not clear. Let light come from one side."],
    "say.cam.hold": ["بہت اچھا، فون ساکن رکھیں۔", "Good, hold still."],
    "say.cam.taken": ["تصویر لے لی گئی۔", "Photo taken."],
    "say.scan.none": ["اس تصویر میں بریل نہیں ملی۔ دوبارہ کوشش کریں۔", "No Braille found in this photo. Please try again."],
    "say.scan.done": ["پڑھائی مکمل ہو گئی۔", "Finished reading."],
    "say.scan.doubt": ["یہ پڑھائی مشکوک ہے۔", "This reading is doubtful."],
    "say.card.maybe": ["یہ ان میں سے ایک ہے۔", "It is one of these."],
    "card.tip": ["کارڈ پر پہلے پورا خانہ ⠿ بنائیں، پھر حرف۔ اس سے ایپ کو نقطوں کی جگہ ٹھیک معلوم ہوتی ہے۔", "Put a full cell ⠿ on the card before the letter, so the app knows exactly where the dots sit."],

    "learn.title": ["بریل سیکھیں", "Learn Braille"], "learn.lessons": ["اسباق", "Lessons"], "learn.lessons.sub": ["چند حروف ایک وقت میں", "A few letters at a time"],
    "learn.quiz": ["کوئز", "Quiz"], "learn.quiz.sub": ["جو بھولیں وہ دوبارہ پوچھے گا", "Repeats what you miss"],
    "learn.keys": ["چھ نقطہ کی بورڈ", "6-dot keyboard"], "learn.keys.sub": ["خود بریل لکھیں", "Write Braille yourself"],
    "learn.games": ["کھیل", "Games"], "learn.games.sub": ["کھیل کھیل میں بریل", "Play with Braille"],
    "game.first": ["پہلا حرف", "First letter"], "game.first.sub": ["تصویر دیکھیں یا لفظ سنیں، پہلا حرف ڈھونڈیں", "See or hear a word, find its first letter"],
    "game.spell": ["لفظ بنائیں", "Build the word"], "game.spell.sub": ["ایک ایک حرف بریل میں لکھیں", "Write it in Braille, letter by letter"],
    "game.pairs": ["جوڑے ملائیں", "Find the pairs"], "game.pairs.sub": ["حرف اور اس کے نقطے ساتھ لائیں", "Match each letter with its dots"], "game.card": ["کارڈ {n}", "Card {n}"], "game.tries": ["کوششیں: {n}", "Tries: {n}"],
    "say.game.first": ["اس لفظ کا پہلا حرف کون سا ہے؟", "What is the first letter of this word?"],
    "say.game.spell": ["یہ لفظ بریل میں لکھیں۔", "Write this word in Braille."],
    "say.game.pairs": ["دو دو کارڈ کھولیں، اور حرف کو اس کے نقطوں سے ملائیں۔", "Open two cards at a time and match each letter with its dots."],
    "say.game.pair": ["جوڑا مل گیا!", "A pair!"],
    "say.game.done": ["شاباش! کھیل مکمل ہو گیا۔", "Well done! Game finished."],
    "badge.lesson": ["پہلا سبق", "First lesson"], "badge.points": ["100 پوائنٹ", "100 points"], "badge.streak": ["3 دن لگاتار", "3 days in a row"], "badge.game": ["پہلا کھیل", "First game"], "badge.ten": ["10 حروف یاد", "10 letters known"], "badge.all": ["سب اسباق", "All lessons"], "badge.got": ["مل گیا", "earned"], "badge.not": ["ابھی باقی", "not yet"],
    "learn.chart": ["حروف کا چارٹ", "Letter chart"], "learn.chart.sub": ["سب حروف اور گنتی", "All letters and numbers"],
    "learn.card": ["کیمرہ کارڈ", "Camera cards"], "learn.card.sub": ["کارڈ دکھائیں، حرف سنیں", "Show a card, hear the letter"],
    "learn.progress": ["پیش رفت", "Progress"], "learn.progress.sub": ["والدین اور استاد کے لیے", "For parents and teachers"],
    "learn.continue": ["جاری رکھیں: سبق {n}", "Continue: lesson {n}"], "learn.lesson": ["سبق {n}", "Lesson {n}"], "learn.done": ["مکمل", "done"], "learn.step": ["{a} از {b}", "{a} of {b}"],
    "chart.letters": ["حروف", "Letters"], "chart.digits": ["گنتی", "Numbers"], "chart.words": ["درجہ ۲ الفاظ", "Grade 2 words"], "chart.try": ["کی بورڈ پر بنائیں", "Try on the keyboard"],

    "say.lesson.start": ["آئیے سیکھتے ہیں۔", "Let us learn."],
    "say.lesson.done": ["شاباش! سبق مکمل ہو گیا۔", "Well done! Lesson finished."],
    "say.q.which": ["یہ کون سا حرف ہے؟", "Which letter is this?"],
    "say.q.digit": ["یہ کون سا نمبر ہے؟", "Which number is this?"],
    "say.q.word": ["یہ کون سا لفظ ہے؟", "Which word is this?"],
    "say.q.right1": ["شاباش! بالکل درست۔", "Well done! Correct."],
    "say.q.right2": ["بہت خوب!", "Very good!"],
    "say.q.right3": ["زبردست!", "Excellent!"],
    "say.q.wrong": ["یہ درست نہیں۔ صحیح جواب ہے:", "Not quite. The answer is:"],
    "say.q.tryagain": ["دوبارہ کوشش کریں۔", "Try again."],
    "say.q.again": ["چننے کے لیے دوبارہ چھوئیں۔", "Tap again to choose."],
    "say.q.end": ["کوئز مکمل ہو گیا۔", "Quiz finished."],
    "q.hint": ["مدد", "Hint"], "q.points": ["پوائنٹ", "points"], "q.best": ["سب سے اچھا: {n}", "Best: {n}"], "q.newbest": ["نیا ریکارڈ!", "New record!"], "q.rules": ["درست جواب +10، مدد لے کر +5، لگاتار تین درست پر +5 زیادہ، غلط جواب −5۔", "Right +10, with a hint +5, three in a row +5 extra, wrong −5."],
    "say.pt.15": ["پندرہ پوائنٹ ملے!", "Fifteen points!"], "say.pt.10": ["دس پوائنٹ ملے۔", "Ten points."], "say.pt.5": ["پانچ پوائنٹ ملے۔", "Five points."], "say.pt.-5": ["پانچ پوائنٹ کم ہوئے۔", "Five points lost."], "q.repeat": ["سوال دوبارہ سنیں", "Hear again"], "q.score": ["{a} میں سے {b} درست", "{b} right of {a}"], "q.again": ["ایک اور کوئز", "Another quiz"], "q.missed": ["ان کی مشق کریں:", "Practise these:"], "q.clear": ["صاف کریں", "Clear"], "q.set": ["کس کا کوئز؟", "Quiz on"], "q.start": ["شروع کریں", "Start"], "q.nextlesson": ["اگلا سبق", "Next lesson"], "q.tolist": ["سب اسباق", "All lessons"], "q.newset": ["نئے حروف: {s}", "New letters: {s}"],

    "keys.dot": ["نقطہ {n}", "Dot {n}"], "keys.none": ["کوئی نقطہ نہیں", "no dots"], "keys.notletter": ["یہ حرف نہیں", "Not a letter"],
    "keys.add": ["حرف لکھیں", "Add letter"], "keys.space": ["خالی جگہ", "Space"], "keys.del": ["مٹائیں", "Delete"], "keys.clear": ["سب مٹائیں", "Clear all"], "keys.read": ["لفظ سنیں", "Hear it"],
    "keys.layout": ["کی بورڈ کی شکل", "Keyboard layout"], "keys.cell": ["آسان: ایک ایک نقطہ", "Easy: dot by dot"], "keys.perkins": ["تیز: ایک ساتھ", "Fast: all at once"], "keys.how": ["کیسے؟ دیکھیں", "Show me how"], "keys.fastlabel": ["انگلی پھیریں، اٹھائیں، حرف لکھا گیا", "Slide, lift, and the letter is written"], "keys.placeholder": ["یہاں لفظ بنے گا", "Your word appears here"],
    "keys.hint.cell": ["نقطے چنیں، پھر ’حرف لکھیں‘ دبائیں۔", "Choose dots, then press Add letter."], "keys.why": ["اصل بریل مشین کی طرح: حرف کے سب نقطے ایک ساتھ لکھے جاتے ہیں، اس لیے لکھنا تیز ہوتا ہے۔", "Like a real Braille machine: all the dots of a letter are written at once, so writing is faster."],
    "keys.hint.perkins": ["حرف کے نقطوں پر انگلی پھیریں، یا سب ایک ساتھ دبائیں۔ انگلی اٹھاتے ہی حرف لکھا جائے گا۔", "Slide a finger over the dots of a letter, or press them together. Lift, and the letter is written."],
    "say.keys.demo": ["دیکھیں: نقطہ ایک، پھر نقطہ دو۔ انگلی اٹھائی، اور بے لکھا گیا۔", "Watch: dot one, then dot two. Lift the finger, and bay is written."],
    "say.keys.deleted": ["مٹا دیا۔", "Deleted."], "say.keys.empty": ["ابھی کچھ نہیں لکھا۔", "Nothing written yet."], "say.keys.space": ["خالی جگہ", "Space"], "say.keys.bad": ["ان نقطوں سے کوئی حرف نہیں بنتا۔", "These dots are not a letter."],

    "prog.streak": ["لگاتار دن", "days in a row"], "prog.lessons": ["اسباق مکمل", "lessons done"], "prog.known": ["حروف یاد", "letters known"], "prog.answers": ["درست جوابات", "correct answers"],
    "prog.new": ["نیا", "new"], "prog.learning": ["سیکھ رہے ہیں", "learning"], "prog.strong": ["یاد ہے", "known"], "prog.hard": ["مشکل حروف", "Hardest letters"], "prog.share": ["رپورٹ بھیجیں", "Share report"], "prog.save": ["رپورٹ فون میں محفوظ کریں", "Save report to this device"], "prog.points": ["کل پوائنٹ", "points in all"], "prog.badges": ["انعام", "Badges"], "file.saved": ["ڈاؤن لوڈز میں محفوظ ہو گیا: {f}", "Saved in Downloads: {f}"], "file.failed": ["محفوظ نہیں ہو سکا۔", "Could not save."], "prog.empty": ["سبق یا کوئز شروع کریں، پیش رفت یہاں نظر آئے گی۔", "Start a lesson or quiz and progress will show here."],

    "hist.title": ["محفوظ صفحے", "Saved pages"], "hist.clear": ["سب مٹائیں", "Delete all"], "hist.search": ["تلاش کریں", "Search"], "hist.empty": ["پڑھے ہوئے صفحے یہاں محفوظ ہوں گے۔", "Pages you read are saved here."], "hist.nomatch": ["کچھ نہیں ملا۔", "Nothing found."], "hist.confirm": ["سب محفوظ صفحے مٹا دیں؟", "Delete all saved pages?"], "hist.del": ["یہ صفحہ مٹائیں", "Delete this page"], "hist.deleted": ["مٹا دیا گیا", "Deleted"],

    "set.lang": ["زبان", "Language"], "set.guide": ["بول کر رہنمائی", "Voice guide"], "set.guide.sub": ["ایپ سوال اور بٹن بول کر بتائے", "The app speaks questions and choices"],
    "set.voice": ["آواز", "Voice"], "set.voice.auto": ["خود چنے", "Automatic"], "set.voice.builtin": ["ایپ کی آواز", "App voice"], "set.voice.phone": ["فون کی آواز", "Phone voice"],
    "set.voice.test": ["آواز آزمائیں", "Test the voice"], "set.voice.nophone": ["اس فون میں اردو آواز نہیں، اس لیے ایپ کی اپنی آواز بولتی ہے۔ گوگل کی مفت اردو آواز زیادہ صاف ہے: بٹن دبائیں، پھر ’اردو‘ چنیں۔ یہ ایک بار انٹرنیٹ لیتی ہے۔", "This phone has no Urdu voice, so the app uses its own. Google's free Urdu voice is clearer: press the button and choose Urdu. It needs the internet once."],
    "set.voice.webnone": ["اس براؤزر میں اردو آواز نہیں۔ لفظ حرف بہ حرف سنائے جائیں گے۔ مکمل آواز کے لیے اینڈرائیڈ ایپ استعمال کریں۔", "This browser has no Urdu voice, so words are spelled letter by letter. The Android app has a full voice."],
    "set.theme": ["رنگ", "Colours"], "theme.night": ["رات", "Night"], "theme.day": ["دن", "Day"], "theme.sand": ["ریت", "Sand"], "theme.sky": ["آسمان", "Sky"], "theme.forest": ["جنگل", "Forest"], "theme.strong": ["نمایاں", "Bold"],
    "set.voice.get": ["بہتر اردو آواز لگائیں", "Add a better Urdu voice"], "set.size": ["اردو متن کا سائز", "Urdu text size"], "set.vibrate": ["تھرتھراہٹ", "Vibration"], "set.sounds": ["نقطوں کی آوازیں", "Dot sounds"],
    "set.reset": ["پیش رفت مٹائیں", "Erase progress"], "set.reset.confirm": ["سیکھنے کی ساری پیش رفت مٹا دیں؟", "Erase all learning progress?"],
    "set.privacy": ["آپ کی تصویریں اسی فون میں رہتی ہیں۔ نہ اکاؤنٹ، نہ اشتہار، نہ انٹرنیٹ۔", "Your photos stay on this phone. No account, no ads, no internet."],
    "set.about": ["اردو بریل پڑھنے اور سیکھنے کے لیے مفت ایپ", "A free app to read and learn Urdu Braille"],

    "wel.hear": ["آواز سے سنیں", "Hear this screen"], "say.wel.lang": ["خوش آمدید۔ اردو کے لیے اوپر والا بٹن دبائیں۔", "For English press the lower button."],
    "wel.hi": ["خوش آمدید", "Welcome"], "wel.start": ["شروع کریں", "Start"], "wel.change": ["زبان یا استعمال کرنے والا بدلیں", "Change language or user"], "wel.lang": ["زبان چنیں · Choose a language", "زبان چنیں · Choose a language"],
    "wel.who": ["ایپ کون استعمال کرے گا؟", "Who will use the app?"],
    "wel.blind": ["نابینا یا کم نظر", "Blind or low vision"], "wel.blind.sub": ["آواز سے رہنمائی اور نمایاں رنگ", "Voice guide and bold colours"],
    "wel.sighted": ["والدین، استاد یا دوسرے", "Parent, teacher or other"], "wel.sighted.sub": ["بعد میں ترتیبات سے بدل سکتے ہیں", "You can change this in Settings"],
    "say.wel.who": ["آوازِ بریل میں خوش آمدید۔ اوپر والا بٹن نابینا یا کم نظر کے لیے ہے، نیچے والا والدین اور استاد کے لیے۔", "Welcome to Awaaz-e-Braille. The top button is for blind or low vision users, the lower one for parents and teachers."],
    "say.wel.back": ["خوش آمدید! شروع کرنے کے لیے اوپر والا بڑا بٹن دبائیں۔", "Welcome! Press the big top button to start."],
    "say.wel.ready": ["ایپ تیار ہے۔ پڑھنے کے لیے کیمرے کا بڑا بٹن دبائیں، یا نیچے سے سیکھیں کا حصہ کھولیں۔", "The app is ready. Press the big camera button to read, or open Learn at the bottom."],
    "say.voice.test": ["السلام علیکم! میں آپ کے لیے بریل پڑھوں گا۔", "Hello! I will read Braille for you."],
    "say.voice.wait": ["ایک لمحہ، پڑھ رہا ہوں۔", "One moment, reading."],

    "err.image": ["یہ تصویر نہیں کھلی۔ دوسری تصویر چنیں۔", "This image could not be opened. Choose another."], "err.engine": ["پڑھنے میں خرابی ہوئی۔ دوبارہ کوشش کریں۔", "Something went wrong while reading. Please try again."], "err.speech": ["آواز نہیں چل سکی۔", "Speech failed."], "err.share": ["بھیجا نہیں جا سکا۔", "Could not share."],
};

let lang = "ur";
export const getLang = () => lang;
export function t(key, vars) {
    const v = STR[key];
    if (!v) return key;
    let s = v[lang === "en" ? 1 : 0];
    if (vars) for (const k of Object.keys(vars)) s = s.replace(`{${k}}`, vars[k]);
    return s;
}
export function setLang(l) {
    lang = l === "en" ? "en" : "ur";
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ur" ? "rtl" : "ltr";
    document.title = t("app.name");
    translate(document);
}
export function translate(root) {
    for (const el of root.querySelectorAll("[data-t]")) el.textContent = t(el.dataset.t);
    // The name in the colours of the logo: its last part is the green-blue one.
    for (const el of root.querySelectorAll("[data-name]")) {
        const [, first, last] = /^(.*[-\s])(.+)$/.exec(t("app.name")), i = document.createElement("i");
        i.textContent = last; el.replaceChildren(first, i);
    }
    for (const el of root.querySelectorAll("[data-tl]")) { el.setAttribute("aria-label", t(el.dataset.tl)); el.title = t(el.dataset.tl); }
    for (const el of root.querySelectorAll("[data-tp]")) el.placeholder = t(el.dataset.tp);
}
