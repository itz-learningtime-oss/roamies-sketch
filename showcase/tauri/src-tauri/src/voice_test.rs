// Checks for the paths voice.rs took on in recent changes that run without a window or a helper: what the sidecar
// hears from the voice helper (live conversation modes, the speech language, the mic list, pen areas) and how the
// helper's own exits are counted for diagnostics.

use super::*;

#[test]
fn a_take_tells_the_sidecar_what_started_it() {
    let m = for_sidecar(&json!({ "type": "state", "state": "listening", "mode": "wake" })).unwrap();
    assert_eq!(m, json!({ "type": "voice_state", "state": "listening", "mode": "wake" }));
    let m = for_sidecar(&json!({ "type": "state", "state": "idle" })).unwrap();
    assert_eq!(m, json!({ "type": "voice_state", "state": "idle", "mode": null }));
}

#[test]
fn final_words_reach_the_sidecar_with_their_area_and_timing_only() {
    let area = json!({ "png": "abc", "rect": [1, 2, 3, 4] });
    let msg = json!({ "type": "final", "text": "what is this", "area": area, "ms": 420, "via": "parakeet", "extra": true });
    let m = for_sidecar(&msg).unwrap();
    assert_eq!(m, json!({ "type": "voice", "text": "what is this", "area": area, "ms": 420, "via": "parakeet" }));
}

#[test]
fn errors_languages_and_mics_pass_through_renamed() {
    let m = for_sidecar(&json!({ "type": "error", "message": "no mic" })).unwrap();
    assert_eq!(m, json!({ "type": "voice_error", "message": "no mic" }));
    let m = for_sidecar(&json!({ "type": "lang", "lang": "ar-SA", "engine": "apple", "server": true })).unwrap();
    assert_eq!(m, json!({ "type": "voice_lang", "lang": "ar-SA", "engine": "apple", "server": true }));
    let m = for_sidecar(&json!({ "type": "mics", "mics": ["Built-in", "USB"], "picked": "USB" })).unwrap();
    assert_eq!(m, json!({ "type": "voice_mics", "mics": ["Built-in", "USB"], "picked": "USB" }));
}

#[test]
fn overlay_only_and_unknown_messages_stay_off_the_sidecar() {
    for t in ["partial", "level", "nonsense"] {
        assert_eq!(for_sidecar(&json!({ "type": t, "text": "hi" })), None, "{t}");
    }
    assert_eq!(for_sidecar(&json!({ "text": "no type" })), None);
}

#[test]
fn helper_exits_keep_the_latest_and_count_them_all() {
    let mut exit = None;
    assert_eq!(exit_summary(exit.as_ref()), Value::Null);
    note_exit(&mut exit, json!({ "code": 1, "signal": null }));
    assert_eq!(exit_summary(exit.as_ref()), json!({ "last": { "code": 1, "signal": null }, "times": 1 }));
    let crash = json!({ "code": -1073741795, "hex": "0xC000001D", "meaning": "illegal instruction" });
    note_exit(&mut exit, crash.clone());
    assert_eq!(exit_summary(exit.as_ref()), json!({ "last": crash, "times": 2 }));
}
