export const campaigns = [
  {slug:"birthday-surprise", name:"Birthday Surprise", message:"Make a personal birthday surprise with photos and a link you can send at midnight."},
  {slug:"digital-invitation", name:"Digital Invitation", message:"Share an invitation and collect RSVPs in one place."},
  {slug:"smart-registration", name:"Smart Registration", message:"Collect event registrations and export your list."},
  {slug:"interactive-resume", name:"Interactive Résumé", message:"Share your experience and projects with one résumé link."},
  {slug:"product-catalogue", name:"Product Catalogue", message:"Show your products and let buyers enquire on WhatsApp."},
];
export function campaignFor(value: unknown) {
  return campaigns.find(item => item.slug === value);
}
export function referralDestination(value: unknown) {
  const campaign = campaignFor(value);
  return campaign ? "/templates/" + campaign.slug : "/templates";
}
