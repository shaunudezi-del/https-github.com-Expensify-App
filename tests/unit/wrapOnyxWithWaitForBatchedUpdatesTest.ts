import ONYXKEYS from '@src/ONYXKEYS';

import Onyx from 'react-native-onyx';

import waitForBatchedUpdates from '../utils/waitForBatchedUpdates';
import wrapOnyxWithWaitForBatchedUpdates from '../utils/wrapOnyxWithWaitForBatchedUpdates';

jest.mock('../utils/waitForBatchedUpdates');

const mockedWaitForBatchedUpdates = jest.mocked(waitForBatchedUpdates);
const originalMerge = Onyx.merge;
const originalMultiSet = Onyx.multiSet;

function createMergeMock(getResult: () => Promise<void> = () => Promise.resolve()) {
    let callCount = 0;
    const method: typeof Onyx.merge = () => {
        callCount += 1;
        return getResult();
    };
    return {method, getCallCount: () => callCount};
}

function createMultiSetMock(getResult: () => Promise<void> = () => Promise.resolve()) {
    let callCount = 0;
    const method: typeof Onyx.multiSet = () => {
        callCount += 1;
        return getResult();
    };
    return {method, getCallCount: () => callCount};
}

describe('wrapOnyxWithWaitForBatchedUpdates', () => {
    beforeEach(() => {
        Onyx.merge = originalMerge;
        Onyx.multiSet = originalMultiSet;
        mockedWaitForBatchedUpdates.mockReset();
        mockedWaitForBatchedUpdates.mockResolvedValue(undefined);
    });

    afterEach(() => {
        Onyx.merge = originalMerge;
        Onyx.multiSet = originalMultiSet;
    });

    it('wraps each Onyx write once across repeated calls and preserves resolved values', async () => {
        // Given Onyx write methods that resolve successfully
        const merge = createMergeMock();
        const multiSet = createMultiSetMock();
        Onyx.merge = merge.method;
        Onyx.multiSet = multiSet.method;

        // When the helper is called repeatedly and both writes are made
        wrapOnyxWithWaitForBatchedUpdates(Onyx);
        const wrappedMerge = Onyx.merge;
        const wrappedMultiSet = Onyx.multiSet;
        wrapOnyxWithWaitForBatchedUpdates(Onyx);
        const mergeResult = Onyx.merge(ONYXKEYS.SESSION, {email: 'test@example.com'});
        const multiSetResult = Onyx.multiSet({[ONYXKEYS.SESSION]: {email: 'test@example.com'}});

        // Then each method keeps one wrapper, waits once, and keeps its resolved result
        expect(Onyx.merge).toBe(wrappedMerge);
        expect(Onyx.multiSet).toBe(wrappedMultiSet);
        await expect(mergeResult).resolves.toBeUndefined();
        await expect(multiSetResult).resolves.toBeUndefined();
        expect(merge.getCallCount()).toBe(1);
        expect(multiSet.getCallCount()).toBe(1);
        expect(mockedWaitForBatchedUpdates).toHaveBeenCalledTimes(2);
    });

    it('wraps a replacement method without invoking its old wrapper', async () => {
        // Given wrapped methods and replacements assigned after the first wrapping
        const oldMerge = createMergeMock();
        const oldMultiSet = createMultiSetMock();
        Onyx.merge = oldMerge.method;
        Onyx.multiSet = oldMultiSet.method;
        wrapOnyxWithWaitForBatchedUpdates(Onyx);
        const oldWrappedMerge = Onyx.merge;
        const oldWrappedMultiSet = Onyx.multiSet;
        const newMerge = createMergeMock();
        const newMultiSet = createMultiSetMock();
        Onyx.merge = newMerge.method;
        Onyx.multiSet = newMultiSet.method;

        // When the helper wraps the replacement methods and they are called
        wrapOnyxWithWaitForBatchedUpdates(Onyx);
        expect(Onyx.merge).not.toBe(oldWrappedMerge);
        expect(Onyx.multiSet).not.toBe(oldWrappedMultiSet);
        await Onyx.merge(ONYXKEYS.SESSION, {email: 'test@example.com'});
        await Onyx.multiSet({[ONYXKEYS.SESSION]: {email: 'test@example.com'}});

        // Then only the replacement methods run and each gets one wait
        expect(oldMerge.getCallCount()).toBe(0);
        expect(oldMultiSet.getCallCount()).toBe(0);
        expect(newMerge.getCallCount()).toBe(1);
        expect(newMultiSet.getCallCount()).toBe(1);
        expect(mockedWaitForBatchedUpdates).toHaveBeenCalledTimes(2);
    });

    it('keeps an already-wrapped method after spying and restoring it', async () => {
        // Given a method that has already been wrapped
        const merge = createMergeMock();
        Onyx.merge = merge.method;
        wrapOnyxWithWaitForBatchedUpdates(Onyx);
        const wrappedMerge = Onyx.merge;
        const mergeSpy = jest.spyOn(Onyx, 'merge');

        // When the spy is restored and the wrapped method is called
        mergeSpy.mockRestore();
        await Onyx.merge(ONYXKEYS.SESSION, {email: 'test@example.com'});

        // Then the wrapped method remains installed and waits once
        expect(Onyx.merge).toBe(wrappedMerge);
        expect(merge.getCallCount()).toBe(1);
        expect(mockedWaitForBatchedUpdates).toHaveBeenCalledTimes(1);
    });

    it('wraps the original method restored before wrapping', async () => {
        // Given a method spied on before the helper is called
        let multiSetCallCount = 0;
        const multiSet: typeof Onyx.multiSet = () => {
            multiSetCallCount += 1;
            return Promise.resolve();
        };
        Onyx.multiSet = multiSet;
        const multiSetSpy = jest.spyOn(Onyx, 'multiSet');

        // When the spy is restored, then the original method is wrapped and called
        multiSetSpy.mockRestore();
        expect(Onyx.multiSet).toBe(multiSet);
        wrapOnyxWithWaitForBatchedUpdates(Onyx);
        const wrappedMultiSet = Onyx.multiSet;
        await Onyx.multiSet({[ONYXKEYS.SESSION]: {email: 'test@example.com'}});

        // Then the restored original is wrapped once
        expect(Onyx.multiSet).toBe(wrappedMultiSet);
        expect(multiSetCallCount).toBe(1);
        expect(mockedWaitForBatchedUpdates).toHaveBeenCalledTimes(1);
    });

    it('propagates merge and multiSet rejections without waiting', async () => {
        // Given write methods that reject with known errors
        const mergeError = new Error('merge failed');
        const multiSetError = new Error('multiSet failed');
        Onyx.merge = createMergeMock(() => Promise.reject(mergeError)).method;
        Onyx.multiSet = createMultiSetMock(() => Promise.reject(multiSetError)).method;
        wrapOnyxWithWaitForBatchedUpdates(Onyx);

        // When each rejected write is called and awaited, then each exact error propagates without waiting
        await expect(Onyx.merge(ONYXKEYS.SESSION, {email: 'test@example.com'})).rejects.toBe(mergeError);
        await expect(Onyx.multiSet({[ONYXKEYS.SESSION]: {email: 'test@example.com'}})).rejects.toBe(multiSetError);
        expect(mockedWaitForBatchedUpdates).not.toHaveBeenCalled();
    });
});
