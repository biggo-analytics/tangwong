import { TableDO } from './table-do';

/**
 * Dummy tables keep living in the namespace they were created in before games became modules
 * (the binding DUMMY), so tables saved in production stay where they are. The code is the shared
 * table host; the game comes from the table id (dum-1 → dummy). New games use TABLE.
 */
export class DummyDO extends TableDO {}
