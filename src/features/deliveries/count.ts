import { QUANTITY_SCALE } from '../../domain/documents/types'

/** 4000 thousandths is "4", and two and a half is "2.5". */
export const count = (milli: number): string => String(milli / QUANTITY_SCALE)
