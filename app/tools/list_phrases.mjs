import { clear, phrases } from "../www/js/content.js";
console.log(JSON.stringify(phrases().map((p) => [p, clear(p)])));
