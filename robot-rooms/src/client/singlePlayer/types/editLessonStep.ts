// The steps that teach editing, in the order people come to them: a part of the tutorial, and the whole of the lesson a
// multiplayer room gives whoever is new to edit mode (see EditLessonStepUtil, EditLessonUtil).
export const EDIT_LESSON_STEPS = ["change_camera_angle", "select_block", "change_texture", "add_block", "remove_block",
    "change_texture_back", "exit_edit_mode"] as const;

export type EditLessonStep = typeof EDIT_LESSON_STEPS[number];
