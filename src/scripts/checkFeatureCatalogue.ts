import { config } from "../config/config.js";
import mongoose from "mongoose";
import { checkFeatures, MAX_SHARE, MIN_PLACES } from "./featureCheck.js";

/**
 * Compares the Feature catalogue with the Places in the database. Run by hand
 * after an import of Places:  npm run features:check
 *
 * Only reads. Exits with 1 when there are unreviewed Amenities or the check
 * failed, otherwise 0; a Feature out of bounds is only a warning.
 * What to do with the result: README.md, "Feature catalogue check".
 */

const percent = (share: number) => `${(share * 100).toFixed(1)}%`;

const check = async () => {
  // Both off, or Mongoose would create the Place collection and its indexes
  // in whatever database it is connected to.
  await mongoose.connect(config.mongoUri, {
    autoIndex: false,
    autoCreate: false,
  });
  try {
    const { visiblePlaces, unreviewed, features, gone } = await checkFeatures();
    console.log(`Visible Places: ${visiblePlaces}`);

    console.log(`\nUnreviewed Amenities: ${unreviewed.length}`);
    for (const { amenity, categories, places } of unreviewed) {
      console.log(`  ${amenity} (${categories.join(", ")}): ${places}`);
    }

    console.log("\nFeatures:");
    for (const { feature, places, share, tooFew, tooCommon } of features) {
      const warnings = [
        ...(tooFew ? [`fewer than ${MIN_PLACES} Places`] : []),
        ...(tooCommon ? [`more than ${MAX_SHARE * 100}% of Places`] : []),
      ];
      const mark = warnings.length ? `  <- ${warnings.join(", ")}` : "";
      console.log(
        `  ${feature.label} (${feature.id}): ${places}, ${percent(share)}${mark}`,
      );
    }

    console.log(`\nIn the catalogue, on no visible Place: ${gone.length}`);
    for (const amenity of gone) console.log(`  ${amenity}`);

    if (unreviewed.length) {
      console.log(
        '\nUnreviewed Amenities found. What to do: README.md, "Feature catalogue check".',
      );
      process.exitCode = 1;
    }
  } finally {
    await mongoose.disconnect();
  }
};

check().catch((error) => {
  console.error("Feature check failed:", error);
  process.exit(1);
});
