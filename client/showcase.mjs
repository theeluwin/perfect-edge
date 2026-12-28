import {programs} from './generated/catalog.mjs';
import {authored} from './plan.mjs';

// Editor changes must not mutate the shared program definitions.
export const showcases=Object.fromEntries(Object.entries(programs).map(
 ([id,items])=>[id,items.map(authored)]
));
