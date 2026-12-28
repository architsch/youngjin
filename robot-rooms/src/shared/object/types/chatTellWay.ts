// Whether one sent to tell someone something can go to them (see ChatTellUtil.judge): by a way short enough ("open");
// by none at all, though they are near ("closed"); or it can't tell where they are ("lost").
export type ChatTellWay = "open" | "closed" | "lost";
