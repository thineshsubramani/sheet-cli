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
        const mark = name => GLib.file_set_contents(dir + '/' + name, 'ready');
        let before;
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            if (!this.dialog) {
                if (Main.overview.visible) Main.overview.hide();
                if (Main.actionMode !== Shell.ActionMode.NORMAL) return GLib.SOURCE_CONTINUE;
                this.toggle();
                return GLib.SOURCE_CONTINUE;
            }
            if (!this.db) return GLib.SOURCE_CONTINUE;
            if (!before) {
                this.entry.set_text('go for cond struct');
                if (this.result.cards.length !== 3) throw Error('Missing cards');
                const press = k => this.key({get_key_symbol: () => k,
                    get_state: () => Clutter.ModifierType.MOD1_MASK});
                for (const key of [Clutter.KEY_z, Clutter.KEY_t, Clutter.KEY_q, Clutter.KEY_f])
                    press(key);
                if (!this.docked || this.focus !== 0) throw Error('Layout state lost');
                press(Clutter.KEY_m);
                this.entry.set_text('cmp go rust struct');
                if (this.result.cards.length !== 2) throw Error('Missing comparison');
                before = this.db;
                mark('reload');
                return GLib.SOURCE_CONTINUE;
            }
            if (this.db === before) return GLib.SOURCE_CONTINUE;
            this.toggle();
            if (this.dialog.visible) throw Error('Dialog still visible');
            this.toggle();
            if (this.entry.get_text() !== 'cmp go rust struct') throw Error('Query lost');
            this.toggle();
            mark('passed');
            return GLib.SOURCE_REMOVE;
        });
    }
}
