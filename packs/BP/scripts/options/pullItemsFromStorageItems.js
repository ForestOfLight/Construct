import { BuilderOption } from '../classes/Builder/BuilderOption';
import { disablePullItemsFromStorageItems } from './admin/disablePullItemsFromStorageItems';

export const pullItemsFromStorageItems = new BuilderOption({
    identifier: 'pullItemsFromStorageItems',
    order: 4,
    displayName: { translate: 'construct.option.pullitemsfromstorageitems.name' },
    description: { translate: 'construct.option.pullitemsfromstorageitems.description' },
    howToUse: { translate: 'construct.option.pullitemsfromstorageitems.howto' },
    lock: {
        isLocked: () => disablePullItemsFromStorageItems.isEnabled(),
        reason: { translate: 'construct.option.lockedbyadmin' }
    }
});
