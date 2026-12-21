import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detectRecipeLanguage } from "../detect-language";

const chatGptSharePage = readFileSync(
  join(__dirname, "fixtures", "chatgpt-share-carrot-cake.txt"),
  "utf8",
);

const ukrainianRecipeOnEnglishSite = `Home Recipes About Contact Subscribe to our newsletter Log in Sign up for free
Privacy policy Terms of service Cookie settings Follow us on Instagram and TikTok
Борщ Інгредієнти: Буряк — 300 г. Картопля — 400 г. Капуста — 250 г. Вода — 2 л. Сіль — 1 ч. л.
Leave a comment Share this recipe Print Jump to recipe Read more articles from our blog`;

const englishRecipeOnUkrainianSite = `Головна Рецепти Про нас Контакти Підписатися на розсилку Увійти Зареєструватися
Політика конфіденційності Умови використання Слідкуйте за нами в соцмережах
Pancakes. Ingredients: 200 g flour, 2 eggs, 300 ml milk, 1 tbsp sugar, a pinch of salt. Whisk and fry.
Залишити коментар Поділитися рецептом Друкувати Читати більше статей у нашому блозі`;

describe("detectRecipeLanguage", () => {
  describe("whole recipe text", () => {
    it("returns uk for a Ukrainian recipe", () => {
      expect(
        detectRecipeLanguage(
          "Сирники. Сир — 500 г, яйце — 1 шт., борошно — 3 ст. л. Змішати і обсмажити.",
        ),
      ).toBe("uk");
    });

    it("returns uk for a Russian recipe, since Russian sources are written in Ukrainian", () => {
      expect(
        detectRecipeLanguage(
          "Сырники. Творог — 500 г, яйцо — 1 шт., мука — 3 ст. л. Смешать и обжарить.",
        ),
      ).toBe("uk");
    });

    it("returns en for an English recipe", () => {
      expect(
        detectRecipeLanguage(
          "Tomato toast. 2 slices of bread, 1 tomato, 1 tbsp olive oil. Toast and top.",
        ),
      ).toBe("en");
    });

    it("returns null when the text has too few letters to tell", () => {
      expect(detectRecipeLanguage("200 г 1 2 3")).toBeNull();
    });
  });

  describe("recipe inside page chrome in another language", () => {
    it("returns uk for the ChatGPT share page of a Ukrainian recipe", () => {
      expect(detectRecipeLanguage(chatGptSharePage)).toBe("uk");
    });

    it("returns uk for a Ukrainian recipe on a site with English chrome", () => {
      expect(detectRecipeLanguage(ukrainianRecipeOnEnglishSite)).toBe("uk");
    });

    it("returns en for an English recipe on a site with Ukrainian chrome", () => {
      expect(detectRecipeLanguage(englishRecipeOnUkrainianSite)).toBe("en");
    });

    it("keeps a Latin brand name inside Ukrainian ingredient lines Ukrainian", () => {
      expect(
        detectRecipeLanguage(
          "Крем: Philadelphia — 280 г, вершкове масло — 70 г, цукрова пудра — 80 г.",
        ),
      ).toBe("uk");
    });
  });
});
