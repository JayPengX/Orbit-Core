// Job 2d: job 2b again, on job 2c's answers (11-12's prompts).
import { run } from '../lib.mjs';
import { reviewOf } from './2b-review.mjs';
run('2d-review', reviewOf('2c-run'), 9000);
