// Who may do what. Every request that touches something asks here and nowhere else, so that houses that belong to somebody alone
// can come one day without looking for the places. For now everybody who may be here at all sees and does everything.

/** Where nobody has to say who they are. */
export const ANYBODY = Object.freeze({id: '', name: ''});

/**
 * @param user {id, name}, or null: somebody who has not signed in
 * @param what 'ask' the model, 'change-key' (also the limit of what it may cost), 'list' (houses at all), 'sets' (what is added to the catalogue here), 'models' (the installed model packages), 'install' or remove one, 'create', 'read', 'write', 'delete' one
 * @param project its record (with `owner`), where it is about one
 */
// eslint-disable-next-line no-unused-vars
export function may(user, what, project) {
    return user !== null;
}
