import { ACTIONS } from './actions';
import { ANIMALS } from './animals';
import { BODY } from './body';
import { CLOTHES } from './clothes';
import { FEELINGS } from './feelings';
import { FESTIVALS } from './festivals';
import { FOOD } from './food';
import { FRUITVEG } from './fruitveg';
import { HOME } from './home';
import { JOBS } from './jobs';
import { MUSIC } from './music';
import { NATURE } from './nature';
import { OBJECTS } from './objects';
import { OFFICE } from './office';
import { SCHOOL } from './school';
import { SHOWS } from './shows';
import { SPORTS } from './sports';
import { THAILAND } from './thailand';
import { THAITHINGS } from './thaithings';
import type { DgCategory } from './types';
import { VEHICLES } from './vehicles';

export type { DgCategory };

/** Every category, in the order the host sees them. */
export const DG_CATEGORIES: readonly DgCategory[] = [
  ANIMALS,
  FOOD,
  FRUITVEG,
  JOBS,
  SPORTS,
  THAILAND,
  HOME,
  VEHICLES,
  ACTIONS,
  SHOWS,
  THAITHINGS,
  NATURE,
  SCHOOL,
  OFFICE,
  BODY,
  CLOTHES,
  MUSIC,
  FESTIVALS,
  FEELINGS,
  OBJECTS,
];
