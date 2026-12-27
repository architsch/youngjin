// The tutorial's steps, in the order people come to them (see TutorialSinglePlayerModeClientConfig).
export const TUTORIAL_STEPS = ["initial", "start_edit", "change_camera_angle", "select_block", "change_texture",
    "add_block", "remove_block", "change_texture_back", "exit_edit_mode", "go_to_npc", "type_chat_message",
    "send_chat_message", "watch_npc_reply", "exit_through_door"] as const;

export type TutorialStep = typeof TUTORIAL_STEPS[number];
