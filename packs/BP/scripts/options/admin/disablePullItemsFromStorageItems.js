import { AdminOption } from '../../classes/Admin/AdminOption';

export const disablePullItemsFromStorageItems = new AdminOption({
    identifier: 'disablePullItemsFromStorageItems',
    order: 3,
    displayName: { translate: 'construct.adminoption.disablepullitemsfromstorageitems.name' },
    description: { translate: 'construct.adminoption.disablepullitemsfromstorageitems.description' }
});
