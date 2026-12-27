import { act } from '@testing-library/react';
import { useState } from 'react';

interface Options {
    onSuccess?: (response: unknown) => void;
    onError?: (errors: Record<string, string>) => void;
    onNetworkError?: (error: Error) => void;
}

/** A request the component under test sent, for the test to answer. */
export interface SentRequest {
    method: string;
    url: string;
    data: Record<string, unknown>;
    succeed: (response?: unknown) => Promise<void>;
    refuse: (errors: Record<string, string>) => Promise<void>;
    fail: () => Promise<void>;
}

/**
 * A stand-in for Inertia's `useHttp` that holds each request until the test
 * answers it, the way the real one does: a 422 fills `errors` and resolves,
 * a failed connection rejects.
 */
export function heldUseHttp(sent: SentRequest[]) {
    return function useHttp<T extends Record<string, unknown>>(
        initial: T = {} as T,
    ) {
        const [data, setAll] = useState(initial);
        const [errors, setErrors] = useState<Record<string, string>>({});
        const [processing, setProcessing] = useState(false);
        const [wasSuccessful, setWasSuccessful] = useState(false);

        const send =
            (method: string) =>
            (url: string, options: Options = {}) =>
                new Promise((resolve, reject) => {
                    setProcessing(true);
                    setErrors({});
                    const answer = (then: () => void) =>
                        act(async () => {
                            setProcessing(false);
                            then();
                        });

                    sent.push({
                        method,
                        url,
                        data,
                        succeed: (response) =>
                            answer(() => {
                                setWasSuccessful(true);
                                options.onSuccess?.(response);
                                resolve(response);
                            }),
                        refuse: (messages) =>
                            answer(() => {
                                setErrors(messages);
                                options.onError?.(messages);
                                resolve(undefined);
                            }),
                        fail: () =>
                            answer(() => {
                                const error = new Error('offline');
                                options.onNetworkError?.(error);
                                reject(error);
                            }),
                    });
                });

        return {
            data,
            errors,
            processing,
            wasSuccessful,
            setData: (key: keyof T, value: unknown) =>
                setAll((current) => ({ ...current, [key]: value })),
            post: send('post'),
            patch: send('patch'),
            delete: send('delete'),
        };
    };
}
