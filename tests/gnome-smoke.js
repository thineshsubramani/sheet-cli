// Only copied into the temporary headless installation by gnome-smoke.sh.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import Sheet from './sheet.js';

export default class TestSheet extends Sheet {
    enable() {
        super.enable();
        const dir = GLib.getenv('SHEET_TEST_DIR');
        if (!dir || GLib.getenv('XDG_RUNTIME_DIR') !== dir + '/run')
            throw Error('Run via tests/gnome-smoke.sh');
        const mark = name => GLib.file_set_contents(dir + '/' + name, 'ready');
        // Exercise Mutter's actual shortcut dispatch on the private virtual seat.
        const seat = Clutter.get_default_backend().get_default_seat();
        const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        const press = (...keys) => {
            for (const symbol of keys)
                keyboard.notify_keyval(GLib.get_monotonic_time(), symbol, Clutter.KeyState.PRESSED);
            for (const symbol of keys.reverse())
                keyboard.notify_keyval(GLib.get_monotonic_time(), symbol, Clutter.KeyState.RELEASED);
        };
        const toggle = () => press(Clutter.KEY_Control_L, Clutter.KEY_Alt_L, Clutter.KEY_m);
        const alt = key => press(Clutter.KEY_Alt_L, key);
        let before;
        const steps = [
            () => {
                if (Main.overview.visible) Main.overview.hide();
                if (Main.actionMode !== Shell.ActionMode.NORMAL) return false;
                toggle();
            },
            () => {
                if (!this.db) return false;
                if (!this.dialog.visible) throw Error('Global shortcut failed');
                this.entry.set_text('go map');
                press(Clutter.KEY_Down);
                press(Clutter.KEY_Tab);
            },
            () => {
                if (this.entry.get_text() !== 'go map set ') throw Error('Tab completion failed');
                this.entry.set_text('go for cond struct');
                if (this.result.cards.length !== 3) throw Error('Missing cards');
                alt(Clutter.KEY_z);
                alt(Clutter.KEY_t);
                alt(Clutter.KEY_q);
                alt(Clutter.KEY_f);
            },
            () => {
                if (!this.docked || this.focus !== 0) throw Error('Layout state lost');
                const frame = this.dialog.contentLayout.get_parent();
                if (frame.width > 430 || this.scroll.height < 100) throw Error('Bad dock size');
                alt(Clutter.KEY_m);
            },
            () => {
                if (this.dialog.contentLayout.get_parent().width < 650) throw Error('Bad float size');
                this.entry.set_text('cmp go rust struct');
                if (this.result.cards.length !== 2) throw Error('Missing comparison');
                before = this.db;
                mark('reload');
            },
            () => {
                if (this.db === before) return false;
                toggle();
            },
            () => {
                if (this.dialog.visible) throw Error('Dialog still visible');
                toggle();
            },
            () => {
                if (this.entry.get_text() !== 'cmp go rust struct' || !this.dialog.visible)
                    throw Error('Query lost');
                press(Clutter.KEY_Escape);
            },
            () => {
                if (this.dialog.visible) throw Error('Escape failed');
                mark('passed');
            },
        ];
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            try {
                if (steps[0]() !== false) steps.shift();
            } catch (error) {
                console.error(error);
                mark('failed');
                return GLib.SOURCE_REMOVE;
            }
            return steps.length ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;
        });
    }
}
