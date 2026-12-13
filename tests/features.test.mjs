// Every feature in FEATURES.md is still in the code (kit/features-check.mjs).
import { checkFeatures } from '../kit/features-check.mjs';
checkFeatures(new URL('..', import.meta.url));
