import type { QueryResolvers } from "../../generated/types.js";
import { FEATURE_GROUPS } from "../../../amenities/features.js";

export const featureGroupsResolver: QueryResolvers["featureGroups"] = () =>
  FEATURE_GROUPS.map(({ id, label, features }) => ({
    id,
    label,
    features: features.map((feature) => ({
      id: feature.id,
      label: feature.label,
    })),
  }));
