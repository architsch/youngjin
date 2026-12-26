import { FieldValue } from "firebase-admin/firestore";

export type DBColumnType =
    | string
    | number
    | boolean
    | Buffer
    | undefined
    | FieldValue
    | {[key: string]: string}
    | {[key: string]: number}
    | {[key: string]: string | number}
    | Array<{[key: string]: string | number}>;