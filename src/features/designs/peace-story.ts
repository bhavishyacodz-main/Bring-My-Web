import { fallbackPalettes } from "./palette";
function stage(
  label: string,
  group: string,
  values: string[],
  labels: string[],
) {
  return {
    tag: "section",
    label,
    children: values.map((text, i) => ({
      tag: "p",
      text,
      group,
      label: labels[i] || group + " " + i,
      required: true,
    })),
  };
}
export const peaceStory = {
  version: 2,
  questions: [],
  base: "smart-registration",
  topic: "memories",
  slug: "little-peace-treaty",
  name: "A Little Peace Treaty",
  description:
    "A personal apology with a sealed letter, bubbles, a scratch card, coupons and a keepsake certificate.",
  theme: "plum",
  colorPalettes: [
    {
      name: "Rose stationery",
      colors: {
        accent: "#a83e52",
        accentText: "#ffffff",
        background: "#fdf8f2",
        surface: "#ffffff",
        text: "#3d0c11",
        muted: "#774850",
        border: "#eed4cc",
      },
    },
    ...fallbackPalettes.slice(0, 5),
  ],
  paletteIndex: 0,
  labels: ["Title", "Subtitle", "Message", "Details", "Closing"],
  content: [
    "A Little Peace Treaty",
    "",
    "A letter and a few promises for someone special.",
    "",
    "",
  ],
  layout: {
    tag: "story",
    children: [
      stage(
        "cover",
        "Welcome",
        [
          "A Little Peace Treaty",
          "My Favorite Person",
          "I messed up, and you deserve a proper, heartfelt sorry.",
        ],
        ["Title", "Recipient name", "Opening message"],
      ),
      stage(
        "letter",
        "Letter",
        [
          "Wax-Sealed Note",
          "I really messed up, and I hate that I hurt your feelings. You mean the absolute world to me, and you deserve patience, care, and zero silly mistakes.\n\nNo excuses — just a very sincere sorry and a promise to do better every day.",
          "Your Dummy",
        ],
        ["Letter title", "Apology", "Sender name"],
      ),
      stage(
        "bubbles",
        "Excuses",
        [
          "Pop My Excuses",
          "My Ego",
          "Being Silly",
          "Bad Timing",
          "Stubborn Me",
          "Slow Reply",
          "Overthinking",
          "Dumb Move",
          "My Fault",
          "Oops!",
        ],
        ["Bubble game title"],
      ),
      stage(
        "scratch",
        "Secret",
        [
          "Rose-Gold Secret",
          "Even when I'm being a total dummy, my favorite place in the entire universe is right next to you. ❤️",
        ],
        ["Card title", "Hidden message"],
      ),
      stage(
        "coupons",
        "Coupons",
        [
          "Official Bribe Menu",
          "🍜 Food of Your Choice",
          "🫂 Unlimited Hugs",
          "🎬 Movie Night Pick",
          "🍦 Late-Night Ice Cream",
          "🏆 100% Win Argument",
          "✨ Full Day of Spoiling",
        ],
        ["Menu title"],
      ),
      stage(
        "certificate",
        "Finale",
        ["The Peace Treaty", "Certificate of Forgiveness"],
        ["Final question heading", "Certificate title"],
      ),
    ],
  },
};
