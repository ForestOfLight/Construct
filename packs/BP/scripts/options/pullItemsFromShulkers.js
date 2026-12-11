import { BuilderOption } from '../classes/Builder/BuilderOption';
import { disablePullItemsFromShulkers } from './admin/disablePullItemsFromShulkers';

export const pullItemsFromShulkers = new BuilderOption({
    identifier: 'pullItemsFromShulkers',
    order: 4,
    displayName: { translate: 'construct.option.pullitemsfromshulkers.name' },
    description: { translate: 'construct.option.pullitemsfromshulkers.description' },
    howToUse: { translate: 'construct.option.pullitemsfromshulkers.howto' },
    lock: {
        isLocked: () => disablePullItemsFromShulkers.isEnabled(),
        reason: { translate: 'construct.option.lockedbyadmin' }
    }
});
