// Checks for the paths act.rs took on in recent changes, through the logic.rs helpers it leans on, so they run on any
// system: typing one character at a time (emoji halves together), the hover step, picking one of many matches near
// some text, and following the plan's window when it moves, closes or opens another.

use crate::logic::*;

fn strs(a: &[&str]) -> Vec<String> {
    a.iter().map(|s| s.to_string()).collect()
}

fn win(id: i64, pid: u32, title: &str, w: f64, h: f64) -> Win {
    Win { id, pid, app: "App".into(), exe: "app".into(), title: title.into(), r: Rect::new(0.0, 0.0, w, h) }
}

fn ids(v: &[Win]) -> Vec<i64> {
    v.iter().map(|w| w.id).collect()
}

#[test]
fn typing_sends_each_character_down_then_up() {
    assert_eq!(unicode_strokes('a'), vec![(0x61, false), (0x61, true)]);
    assert_eq!(unicode_strokes('中'), vec![(0x4E2D, false), (0x4E2D, true)]);
}

#[test]
fn typing_an_emoji_keeps_its_halves_together() {
    let s = unicode_strokes('\u{1F44B}');
    assert_eq!(s, vec![(0xD83D, false), (0xDC4B, false), (0xD83D, true), (0xDC4B, true)]);
    let units: Vec<u16> = s.iter().filter(|k| !k.1).map(|k| k.0).collect();
    assert_eq!(String::from_utf16(&units).unwrap(), "\u{1F44B}");
}

#[test]
fn a_wait_after_a_hover_ends_once_the_page_reacts() {
    assert_eq!(react_waits(&["hover", "wait", "click_text"]), vec![1]);
    assert_eq!(react_waits(&["hover", "wait", "hover", "wait"]), vec![1, 3]);
    assert!(react_waits(&["wait", "hover"]).is_empty());
}

#[test]
fn a_hover_names_only_the_new_controls() {
    let before = strs(&["Q3 report", "Home"]);
    assert_eq!(revealed(&before, &strs(&["Q3 report", "More options", "Home", "Delete"])), strs(&["More options", "Delete"]));
    assert!(revealed(&before, &strs(&["Home", "Q3 report"])).is_empty());
    assert_eq!(revealed(&strs(&[" Home "]), &strs(&["Home", "  ", "Pin", "Pin "])), strs(&["Pin"]));
    let many: Vec<String> = (1..=20).map(|i| format!("Item {i}")).collect();
    assert_eq!(revealed(&[], &many), many[..8].to_vec());
}

#[test]
fn near_picks_the_match_under_its_text() {
    let replies = [Rect::new(10.0, 40.0, 40.0, 12.0), Rect::new(10.0, 240.0, 40.0, 12.0), Rect::new(10.0, 440.0, 40.0, 12.0)];
    assert_eq!(nearest_after(&Rect::new(0.0, 200.0, 300.0, 20.0), &replies), Some(1));
    assert_eq!(nearest_after(&Rect::new(0.0, 400.0, 300.0, 20.0), &replies), Some(2));
    // Nothing below: the nearest one above.
    assert_eq!(nearest_after(&Rect::new(0.0, 600.0, 300.0, 20.0), &replies), Some(2));
    assert_eq!(nearest_after(&Rect::new(0.0, 0.0, 10.0, 10.0), &[]), None);
}

#[test]
fn the_plan_follows_its_window_as_it_moves() {
    let mut moved = win(7, 1, "Doc", 800.0, 600.0);
    moved.r = Rect::new(300.0, 200.0, 800.0, 600.0);
    let all = vec![win(9, 2, "Other", 900.0, 700.0), moved];
    let cur = current_window(&all, &win(7, 1, "Doc", 800.0, 600.0)).unwrap();
    assert_eq!((cur.id, cur.r), (7, Rect::new(300.0, 200.0, 800.0, 600.0)));
}

#[test]
fn a_closed_window_hands_over_to_its_apps_front_window() {
    let all = vec![win(9, 2, "Other", 900.0, 700.0), win(3, 1, "", 40.0, 40.0), win(5, 1, "New doc", 800.0, 600.0)];
    assert_eq!(current_window(&all, &win(7, 1, "Doc", 800.0, 600.0)).map(|w| w.id), Some(5));
    assert!(current_window(&all[..1], &win(7, 1, "Doc", 800.0, 600.0)).is_none());
}

#[test]
fn text_is_looked_for_in_windows_opened_over_the_plans() {
    let pinned = win(7, 1, "Doc", 800.0, 600.0);
    let all = vec![win(1, 1, "Save as", 400.0, 300.0), win(9, 2, "Other", 900.0, 700.0), win(2, 1, "New", 800.0, 600.0), pinned.clone(), win(4, 1, "Older", 800.0, 600.0)];
    assert_eq!(ids(&newer_windows(&all, &pinned)), vec![1, 2]);
    let stacked: Vec<Win> = (10..15).map(|i| win(i, 1, "Dialog", 300.0, 200.0)).chain([pinned.clone()]).collect();
    assert_eq!(ids(&newer_windows(&stacked, &pinned)), vec![10, 11, 12]);
    assert!(newer_windows(&[pinned.clone()], &pinned).is_empty());
}
