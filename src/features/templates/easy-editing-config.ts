import type { SiteDocument } from "./template-types";

export interface EasyEditingGroup {
  id: string;
  label: string;
  description: string;
  sectionTypes: readonly string[];
}

const BIO_STUDIO_GROUPS: readonly EasyEditingGroup[] = [
  { id: "design", label: "Design", description: "Choose a complete storefront look", sectionTypes: [] },
  { id: "colours", label: "Colours & type", description: "Choose a colour palette and typography", sectionTypes: [] },
  { id: "profile", label: "Profile & home", description: "Your shop identity and first impression", sectionTypes: ["header", "hero", "about"] },
  { id: "services", label: "Services", description: "Explain what your business offers", sectionTypes: ["services"] },
  { id: "products", label: "Products", description: "Manage products, photos and prices", sectionTypes: ["products"] },
  { id: "reviews", label: "Customer reviews", description: "Show testimonials and feedback", sectionTypes: ["testimonials"] },
  { id: "contact", label: "Contact & footer", description: "Help customers reach your business", sectionTypes: ["contact_info", "footer"] }
];

const SKILLBRIDGE_GROUPS: readonly EasyEditingGroup[] = [
  { id: "design", label: "Website style", description: "Choose a complete academy layout", sectionTypes: [] },
  { id: "colours", label: "Colour palette", description: "Choose your academy colour palette", sectionTypes: [] },
  { id: "academy", label: "Academy identity", description: "Set your academy name and introduction", sectionTypes: ["header", "hero", "about"] },
  { id: "student-confidence", label: "Student confidence", description: "Present academy strengths, proof points and student feedback", sectionTypes: ["trust_bar", "why_choose_us", "testimonials"] },
  { id: "courses", label: "Courses & fees", description: "Manage programmes, descriptions and fee details", sectionTypes: ["services", "pricing"] },
  { id: "questions", label: "Common questions", description: "Answer the questions families ask before enquiring", sectionTypes: ["faq"] },
  { id: "faculty", label: "Faculty", description: "Introduce teachers and mentors", sectionTypes: ["portfolio"] },
  { id: "admissions", label: "Admission enquiries", description: "Configure the public enquiry form", sectionTypes: ["enquiry_form"] },
  { id: "next-step", label: "Final call to action", description: "Guide visitors to the next step", sectionTypes: ["final_cta"] },
  { id: "contact", label: "Contact details", description: "Set admissions contact information", sectionTypes: ["contact_info", "footer"] }
];

export function getEasyEditingGroups(templateId: string, document: SiteDocument): EasyEditingGroup[] {
  if (templateId === "tpl_gym_membership_manager_v1" || templateId === "gym-membership-manager") {
    return [
      { id: "design", label: "Gym website style", description: "Choose the visual direction for your gym", sectionTypes: [] },
      { id: "colours", label: "Brand colours", description: "Set the colours used across your gym website", sectionTypes: [] },
      { id: "profile", label: "Gym identity", description: "Set your gym name, introduction and story", sectionTypes: ["header", "hero", "about"] },
      { id: "services", label: "Training & services", description: "Show the training and coaching you offer", sectionTypes: ["services"] },
      { id: "products", label: "Membership plans", description: "Control membership plan presentation", sectionTypes: ["products"] },
      { id: "reviews", label: "Member testimonials", description: "Show member feedback", sectionTypes: ["testimonials"] },
      { id: "contact", label: "Contact & footer", description: "Help members reach your gym", sectionTypes: ["contact_info", "footer"] },
    ];
  }
  if (templateId === "tpl_rentanything_auto_v1" || templateId === "rent-anything-auto") {
    return [
      { id: "identity", label: "Rental brand", description: "Business name, city and palette", sectionTypes: ["identity"] },
      { id: "hero", label: "Introduction", description: "Headline and scenery", sectionTypes: ["hero"] },
      { id: "fleet", label: "Car selection", description: "Layout and pickup point", sectionTypes: ["fleet"] },
      { id: "guide", label: "Pickup guide", description: "Instructions for renters", sectionTypes: ["guide"] }
    ];
  }
  const source = templateId === "tpl_biostudio_v1"
    ? BIO_STUDIO_GROUPS
    : templateId === "tpl_skillbridge_education_v1"
      ? SKILLBRIDGE_GROUPS
      : document.sections.map((section) => ({
          id: section.type,
          label: section.type.replace(/[_-]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
          description: "Edit this part of your website",
          sectionTypes: [section.type]
        }));
  return source.filter((group) => group.sectionTypes.length === 0 || group.sectionTypes.some((type) => document.sections.some((section) => section.type === type)));
}
