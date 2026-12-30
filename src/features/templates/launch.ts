import { instant } from "@/features/templates/instant/model";
import { educationId } from "./classlink/model";

// Only enabled packages are available to new customers. Existing snapshots
// still resolve through the full registry, including retired templates.
export const launchIds: readonly string[] = [educationId,...instant.map(d=>d.id)];
