import test from "node:test";
import assert from "node:assert/strict";
import { estimateSchedule } from "../lib/coverage-estimate.mjs";
import { guideCopy, guidePath } from "../lib/montreal-guide.mjs";
import { guideQuestions, guideFaqSchema } from "../lib/guide-faq.mjs";

const languages = ["fr", "en", "es"];
const base = "https://guide.example.test/";

test("each Montréal guide has four localized questions and repeats its published office hours", () => {
  const questions = new Set();
  const answers = new Set();
  for (const lang of languages) {
    const items = guideQuestions(lang);
    assert.equal(items.length, 4);
    assert.ok(items[1].answer.includes(guideCopy(lang).hours), lang);
    for (const item of items) {
      assert.deepEqual(Object.keys(item).sort(), ["answer", "question"]);
      assert.ok(typeof item.question === "string" && item.question.trim());
      assert.ok(typeof item.answer === "string" && item.answer.trim());
      questions.add(item.question.trim());
      answers.add(item.answer.trim());
    }
  }
  assert.equal(questions.size, 12);
  assert.equal(answers.size, 12);
});

test("the third answer uses the calculator total for two four-hour posts and one two-hour post", () => {
  const schedule = estimateSchedule([
    { periods: "1", people: "2", minimum: "4" },
    { periods: "1", people: "1", minimum: "2" }
  ]);
  assert.equal(schedule.minMinutes, 600);
  assert.equal(schedule.maxMinutes, 600);
  const example = "2 × 4 + 1 × 2 = " + schedule.minMinutes / 60;
  for (const lang of languages) assert.ok(guideQuestions(lang)[2].answer.includes(example), lang);
});

test("each guide FAQPage reproduces its visible questions and answers in order", () => {
  for (const lang of languages) {
    assert.deepEqual(guideFaqSchema(lang, base), {
      "@context": "https://schema.org", "@type": "FAQPage", inLanguage: lang,
      url: new URL(guidePath(lang), base).href,
      mainEntity: guideQuestions(lang).map(({ question, answer }) => ({
        "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer }
      }))
    });
  }
});

test("unsupported guide languages cannot select another locale's FAQ", () => {
  for (const lang of ["", "EN", "fr-CA", "de", "__proto__", ["en"], null, undefined]) {
    assert.throws(() => guideQuestions(lang));
    assert.throws(() => guideFaqSchema(lang, base));
  }
});
