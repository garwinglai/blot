import { describe, it, expect } from "vitest";
import { quoteWords } from "../quoteWords";

describe("quoteWords: the words a customer said, without their name", () => {
  it("drops a credit stored after a quote (UNREAL, from the site)", () => {
    expect(quoteWords("\"HOLY MOLY~ IT DIDN'T TAKE MORE THAN ONE BITE AND WOW~ THEY'RE FANTASTIC!\" – Marcilea"))
      .toBe("HOLY MOLY~ IT DIDN'T TAKE MORE THAN ONE BITE AND WOW~ THEY'RE FANTASTIC!");
    expect(quoteWords("“the caramel peanut nougat tastes just like a snickers bar, but better.” – stacib17_7233"))
      .toBe("the caramel peanut nougat tastes just like a snickers bar, but better.");
  });

  it("leaves a quote the owner typed without a credit as it is, dashes inside it too", () => {
    expect(quoteWords("Our last contractor disappeared for two weeks mid-job. Harbor showed up every single day."))
      .toBe("Our last contractor disappeared for two weeks mid-job. Harbor showed up every single day.");
    expect(quoteWords("They gave us a price and it never moved. Not once.")).toBe("They gave us a price and it never moved. Not once.");
  });
});
