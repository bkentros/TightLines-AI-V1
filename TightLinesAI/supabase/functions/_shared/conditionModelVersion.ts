/** Shared calibration revision. Session identity stays stable to preserve paid/trial refresh limits. */
export const CONDITION_MODEL_VERSION = "bite_conditions_2026_12_v2" as const;

/** App Store clients predating independent response validation require this wire tag. */
export const LEGACY_RECOMMENDER_CONDITION_MODEL_VERSION = "bite_conditions_2026_09_v1" as const;
export const RECOMMENDER_CONDITION_MODEL_HEADER = "x-finfindr-condition-model";
