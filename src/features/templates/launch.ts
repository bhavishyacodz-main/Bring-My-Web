import { educationId } from "./classlink/model";

// Only enabled packages are available to new customers. Existing snapshots
// still resolve through the full registry, including retired templates.
export const launchIds: readonly string[] = [educationId];

// Starter definitions. No billing, routes or storage are shared with a live site.
export const nextTemplates = [
  [
    "event-rsvp",
    "Event invitations",
    "Guest list",
    "Event,Date,Venue",
    "Guest name,Guests,Attendance",
  ],
  [
    "service-quote",
    "Local services",
    "Quote requests",
    "Services,Area,Prices",
    "Name,Phone,Service",
  ],
  [
    "salon",
    "Salons",
    "Appointment requests",
    "Treatments,Hours,Team",
    "Name,Phone,Preferred time",
  ],
  [
    "photography",
    "Photographers",
    "Shoot enquiries",
    "Portfolio,Packages,Location",
    "Name,Phone,Event date",
  ],
  [
    "tiffin",
    "Meal subscriptions",
    "Meal requests",
    "Menu,Delivery area,Plans",
    "Name,Phone,Plan",
  ],
  [
    "workshop",
    "Workshops",
    "Registrations",
    "Agenda,Instructor,Ticket price",
    "Name,Email,Session",
  ],
  [
    "property",
    "Property listings",
    "Visit requests",
    "Listings,Amenities,Price",
    "Name,Phone,Property",
  ],
  [
    "hostel",
    "Student accommodation",
    "Room enquiries",
    "Rooms,Rent,Facilities",
    "Name,Phone,Move-in date",
  ],
  [
    "freelance",
    "Freelancers",
    "Project briefs",
    "Work,Skills,Rates",
    "Name,Email,Brief",
  ],
  [
    "birthday",
    "Birthday pages",
    "Guest messages",
    "Story,Photos,Invitation",
    "Name,Message",
  ],
].map(([slug, audience, dashboard, sections, fields]) => ({
  slug,
  audience,
  dashboard,
  sections: sections.split(","),
  fields: fields.split(","),
  templateId: "tpl_" + slug.replaceAll("-", "_") + "_v1",
  enabled: false,
}));

// Use a fresh instance for each site, including gallery simulations.
export function createTemplateBase(slug: string, siteId: string) {
  const definition = nextTemplates.find((item) => item.slug === slug);
  if (!definition || !siteId.trim())
    throw new Error("A known template and website are required.");
  const scope = { templateId: definition.templateId, siteId };
  const sections = definition.sections.map((label, index) => ({
    id: "section_" + index,
    label,
    content: "",
    enabled: true,
  }));
  const fields = definition.fields.map((label, index) => ({
    id: "field_" + index,
    label,
    type: label === "Phone" ? "tel" : label === "Email" ? "email" : "text",
  }));
  return {
    scope,
    sections,
    fields,
    guide: sections.map((section) => ({
      target: section.id,
      label: "Add " + section.label.toLowerCase(),
    })),
    dashboard: {
      title: definition.dashboard,
      columns: fields.map((field) => field.id),
    },
  };
}
