import CoachMark from "./coachMark";

// What a first-time hint puts on the screen (see FTUEHint).
export default interface FTUEHintLook
{
    diagram?: {diagram: "drag_up" | "drag_sideways", text: string, placement: "center" | "side"};
    mark?: CoachMark;
    outlinedElementId?: string;
    outlinedCapsule?: {targetElementId: string, thicknessPx: number}; // the same for a pill-shaped control
    arrowElementId?: string;
    hidesChat?: boolean;
}
