import type { Topic } from "./categories";
import type { Package, Question } from "./package";
function starter(
  topic: Topic,
  name: string,
  header: string,
  heading: string,
  body: string,
  detail: string,
  background: string,
  color: string,
  questions?: Question[],
): Package {
  return {
    version: 2,
    topic,
    slug: name.toLowerCase().replaceAll(" ", "-"),
    name,
    base: "smart-registration",
    description: body,
    theme: "forest",
    labels: ["Name", "Subtitle", "Introduction", "Details", "Extra"],
    content: [heading, "", body, "", ""],
    questions: questions ?? [],
    layout: {
      tag: "article",
      children: [
        {
          tag: "header",
          style: { background, color, padding: "8%", minHeight: "310px" },
          children: [
            {
              tag: "small",
              text: header,
              style: { letterSpacing: "2px", fontWeight: "700" },
            },
            {
              tag: "h1",
              text: heading,
              style: {
                fontSize: "clamp(38px,9cqw,86px)",
                letterSpacing: "-1px",
                lineHeight: "1.05",
                margin: "32px 0",
                fontFamily: questions ? "system-ui" : "Georgia",
              },
            },
            {
              tag: "p",
              text: body,
              style: { maxWidth: "480px", lineHeight: "1.6", fontSize: "18px" },
            },
          ],
        },
        {
          tag: "section",
          style: { padding: "7%", background: "#fffaf5", color: "#232222" },
          children: [
            {
              tag: "p",
              text: detail,
              style: { fontSize: "20px", lineHeight: "1.5" },
            },
          ],
        },
        ...(questions ? [{ tag: "registration" }] : []),
      ],
    },
  };
}
const field = (label: string, choices?: string[]): Question =>
  choices
    ? { label, type: "select", choices, required: true }
    : { label, type: "text", required: true };
export const starters = [
  starter(
    "memories",
    "Anniversary Letter",
    "03 / 05   ·   OUR STORY",
    "Three years of us",
    "I still remember our first train ride and that window seat you saved for me.",
    "Here’s to the next stop, and every one after that. With love, A.",
    "#56283c",
    "#ffdfc9",
  ),
  starter(
    "projects",
    "College Project",
    "DESIGN LAB   /   01",
    "A cooler campus",
    "A student project mapping shaded walks between campus buildings.",
    "Method · We measured ten routes at noon. The garden path offered the longest stretch of shade.",
    "#ddff76",
    "#153c33",
  ),
  starter(
    "applications",
    "Workshop Waitlist",
    "NEXT COHORT   /   24 SEATS",
    "Print club",
    "Join the waitlist for a hands-on printmaking workshop.",
    "We’ll call when a place opens. Joining the list does not reserve a seat.",
    "#332453",
    "#f5dbff",
    [field("Preferred session", ["Morning", "Evening"])],
  ),
  starter(
    "feedback",
    "Event Feedback",
    "SPEAKER SERIES   /   SURVEY",
    "How did it go?",
    "Share feedback with the organising team. Your name and phone are included.",
    "We read every response when planning the next session.",
    "#154cb4",
    "#ffffff",
    [
      field("Session rating", ["Excellent", "Good", "Fair", "Poor"]),
      field("What would you change?"),
    ],
  ),
  starter(
    "registration",
    "Club Applications",
    "CAMPUS   /   JOIN US",
    "The film society",
    "Apply to join the student filmmaking team.",
    "Applications are reviewed by the club committee.",
    "#292723",
    "#ffd593",
    [field("Department"), field("Interest", ["Acting", "Camera", "Editing"])],
  ),
  starter(
    "services",
    "Photography Enquiry",
    "STUDIO NILA   /   JABALPUR",
    "Frames of joy",
    "Request a quote for a portrait session or family celebration.",
    "Portraits from ₹1,500 · Dates are confirmed by phone.",
    "#ffe0c1",
    "#461e1c",
    [
      field("Session", ["Portrait", "Family event"]),
      { type: "date", label: "Preferred date", required: true },
    ],
  ),
  starter(
    "portfolios",
    "Creator Media Kit",
    "ANIKA RAI   /   CREATOR",
    "Travel stories",
    "Short films and editorial photography for independent hotels.",
    "Available for brand collaborations and destination shoots.",
    "#103834",
    "#dbffdd",
    [field("Brand name"), field("Project brief")],
  ),
  starter(
    "education",
    "Tuition Enquiry",
    "SCIENCE   /   CLASSES 9–10",
    "Curious Minds",
    "Ask about small-group maths and science classes.",
    "Weekdays · 5–7 pm. A parent or guardian can request a call.",
    "#dceaff",
    "#142e65",
    [field("Class", ["9", "10"]), field("Subject")],
  ),
];
