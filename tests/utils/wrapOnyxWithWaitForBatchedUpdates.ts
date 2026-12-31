import type Onyx from 'react-native-onyx';
import type {Writable} from 'type-fest';

import waitForBatchedUpdates from './waitForBatchedUpdates';

/**
 * Wrap Onyx writes so tests wait for listeners to render after each write.
 *
 * Test files commonly call this from repeated `beforeEach` hooks. Tracking wrapped
 * function references keeps each method at one wrapper even when this helper is called repeatedly.
 */
const wrappedOnyxFunctions = new WeakSet<typeof Onyx.multiSet | typeof Onyx.merge>();

function wrapOnyxWithWaitForBatchedUpdates(onyxInstance: Writable<typeof Onyx>) {
    const multiSetImpl = onyxInstance.multiSet;
    if (!wrappedOnyxFunctions.has(multiSetImpl)) {
        const wrappedMultiSet: typeof Onyx.multiSet = (...args) => multiSetImpl(...args).then((result) => waitForBatchedUpdates().then(() => result));
        // eslint-disable-next-line no-param-reassign
        onyxInstance.multiSet = wrappedMultiSet;
        wrappedOnyxFunctions.add(wrappedMultiSet);
    }

    const mergeImpl = onyxInstance.merge;
    if (!wrappedOnyxFunctions.has(mergeImpl)) {
        const wrappedMerge: typeof Onyx.merge = (...args) => mergeImpl(...args).then((result) => waitForBatchedUpdates().then(() => result));
        // eslint-disable-next-line no-param-reassign
        onyxInstance.merge = wrappedMerge;
        wrappedOnyxFunctions.add(wrappedMerge);
    }
}

export default wrapOnyxWithWaitForBatchedUpdates;
