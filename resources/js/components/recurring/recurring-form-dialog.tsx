import {
    store,
    update,
} from '@/actions/App/Http/Controllers/Recurring/RecurringTransactionController';
import { Field } from '@/components/forecast/forecast-sheet-parts';
import { CategorySelect } from '@/components/transactions/category-select';
import { frequencyLabel } from '@/components/transactions/recurring-charge-row';
import { AmountInput } from '@/components/ui/amount-input';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { orSayItFailed } from '@/lib/recurring-requests';
import { type Account, filterTransactionalAccounts } from '@/types/account';
import { type Category } from '@/types/category';
import { type RecurringSeries } from '@/types/recurring';
import { todayDateString } from '@/utils/date';
import { __ } from '@/utils/i18n';
import { useHttp } from '@inertiajs/react';

const FREQUENCIES = [
    'weekly',
    'monthly',
    'bimonthly',
    'quarterly',
    'semiannual',
    'yearly',
] as const;

type Ends = 'never' | 'on_date' | 'installments';

interface FormData {
    type: 'expense' | 'income';
    name: string;
    amount: number;
    account_id: string;
    category_id: string | null;
    notes: string | null;
    frequency: RecurringSeries['frequency'];
    next_due_on: string;
    ends: Ends;
    ends_on: string | null;
    installments_total: number | null;
    next_installment: number | null;
    ask_amount: boolean;
    /** Where the series was when the form opened; it may move on meanwhile. */
    loaded_next_due_on: string | null;
    loaded_next_installment: number | null;
    [key: string]: string | number | boolean | null;
}

function endsOf(series: RecurringSeries): Ends {
    if (series.installmentsTotal !== null) {
        return 'installments';
    }

    return series.endsOn === null ? 'never' : 'on_date';
}

function initialData(
    series: RecurringSeries | null,
    accounts: Account[],
): FormData {
    if (series === null) {
        return {
            type: 'expense',
            name: '',
            amount: 0,
            account_id: accounts.length === 1 ? accounts[0].id : '',
            category_id: null,
            notes: null,
            frequency: 'monthly',
            next_due_on: todayDateString(),
            ends: 'never',
            ends_on: null,
            installments_total: null,
            next_installment: 1,
            ask_amount: false,
            loaded_next_due_on: null,
            loaded_next_installment: null,
        };
    }

    return {
        type: series.amount > 0 ? 'income' : 'expense',
        name: series.name,
        amount: Math.abs(series.amount),
        account_id: series.accountId,
        category_id: series.categoryId,
        notes: series.notes,
        frequency: series.frequency,
        next_due_on: series.nextDueOn,
        ends: endsOf(series),
        ends_on: series.endsOn,
        installments_total: series.installmentsTotal,
        next_installment: series.nextInstallment ?? 1,
        ask_amount: series.askAmount,
        loaded_next_due_on: series.nextDueOn,
        loaded_next_installment: series.nextInstallment,
    };
}

function toCount(value: string): number | null {
    return value === '' ? null : Number(value);
}

interface FormProps {
    onClose: () => void;
    accounts: Account[];
    categories: Category[];
    /** The series to edit; null sets up a new one. */
    series: RecurringSeries | null;
    onSaved: () => void;
}

type SetField = (key: keyof FormData, value: FormData[string]) => void;
type FieldsProps = {
    data: FormData;
    errors: Partial<Record<string, string>>;
    setField: SetField;
};

/** When it stops: never, on a date, or after so many installments. */
function EndsFields({ data, errors, setField }: FieldsProps) {
    const options: { value: Ends; label: string }[] = [
        { value: 'never', label: __('Never') },
        { value: 'on_date', label: __('On a date') },
        {
            value: 'installments',
            label: __('After a number of installments'),
        },
    ];

    return (
        <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-medium">{__('Ends')}</legend>
            <RadioGroup
                value={data.ends}
                onValueChange={(value) => setField('ends', value)}
                className="gap-2 max-md:gap-0"
            >
                {options.map(({ value, label }) => (
                    <div
                        key={value}
                        className="flex items-center gap-2 max-md:min-h-11"
                    >
                        <RadioGroupItem
                            value={value}
                            id={`recurring-ends-${value}`}
                        />
                        <Label
                            htmlFor={`recurring-ends-${value}`}
                            className="font-normal"
                        >
                            {label}
                        </Label>
                    </div>
                ))}
            </RadioGroup>
            {data.ends === 'on_date' && (
                <Field
                    label={__('End date')}
                    htmlFor="recurring-ends-on"
                    error={errors.ends_on}
                >
                    <Input
                        id="recurring-ends-on"
                        type="date"
                        min={data.next_due_on}
                        value={data.ends_on ?? ''}
                        onChange={(event) =>
                            setField('ends_on', event.target.value)
                        }
                        required
                    />
                </Field>
            )}
            {data.ends === 'installments' && (
                <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-4">
                        <Field
                            label={__('Installments in total')}
                            htmlFor="recurring-installments-total"
                            error={errors.installments_total}
                        >
                            <Input
                                id="recurring-installments-total"
                                type="number"
                                min={1}
                                max={600}
                                value={data.installments_total ?? ''}
                                onChange={(event) =>
                                    setField(
                                        'installments_total',
                                        toCount(event.target.value),
                                    )
                                }
                                required
                            />
                        </Field>
                        <Field
                            label={__('Next one to pay')}
                            htmlFor="recurring-next-installment"
                            error={errors.next_installment}
                        >
                            <Input
                                id="recurring-next-installment"
                                type="number"
                                min={1}
                                max={data.installments_total ?? 600}
                                value={data.next_installment ?? ''}
                                onChange={(event) =>
                                    setField(
                                        'next_installment',
                                        toCount(event.target.value),
                                    )
                                }
                                required
                            />
                        </Field>
                    </div>
                    {data.installments_total !== null &&
                        data.next_installment !== null &&
                        data.next_installment > 1 && (
                            <p className="text-xs text-muted-foreground">
                                {__(
                                    'Starts at :next of :total. Earlier ones are not added.',
                                    {
                                        next: data.next_installment,
                                        total: data.installments_total,
                                    },
                                )}
                            </p>
                        )}
                </div>
            )}
        </fieldset>
    );
}

/** How often it repeats, and when next. */
function ScheduleFields({
    data,
    errors,
    setField,
    series,
}: FieldsProps & { series: RecurringSeries | null }) {
    const today = todayDateString();
    // A paused one may keep a date that went by meanwhile.
    const earliest =
        series !== null && series.nextDueOn < today ? series.nextDueOn : today;

    return (
        <div className="grid gap-4 sm:grid-cols-2">
            <Field
                label={__('Repeats')}
                htmlFor="recurring-frequency"
                error={errors.frequency}
            >
                <Select
                    value={data.frequency}
                    onValueChange={(value) => setField('frequency', value)}
                >
                    <SelectTrigger id="recurring-frequency">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {FREQUENCIES.map((frequency) => (
                            <SelectItem key={frequency} value={frequency}>
                                {frequencyLabel(frequency)}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </Field>
            <Field
                label={series === null ? __('First date') : __('Next date')}
                htmlFor="recurring-next-due-on"
                error={errors.next_due_on}
            >
                <Input
                    id="recurring-next-due-on"
                    type="date"
                    min={earliest}
                    value={data.next_due_on}
                    onChange={(event) =>
                        setField('next_due_on', event.target.value)
                    }
                    required
                />
            </Field>
        </div>
    );
}

/** What each transaction will say. */
function TransactionFields({
    data,
    errors,
    setField,
    accounts,
    categories,
}: FieldsProps & { accounts: Account[]; categories: Category[] }) {
    const account = accounts.find(({ id }) => id === data.account_id);

    return (
        <>
            <ToggleGroup
                type="single"
                variant="outline"
                value={data.type}
                onValueChange={(value) => value && setField('type', value)}
                aria-label={__('Type')}
                className="grid w-full grid-cols-2"
            >
                <ToggleGroupItem value="expense">
                    {__('Expense')}
                </ToggleGroupItem>
                <ToggleGroupItem value="income">{__('Income')}</ToggleGroupItem>
            </ToggleGroup>
            <Field
                label={__('Name')}
                htmlFor="recurring-name"
                error={errors.name}
            >
                <Input
                    id="recurring-name"
                    value={data.name}
                    maxLength={255}
                    onChange={(event) => setField('name', event.target.value)}
                    required
                />
            </Field>
            <Field
                label={__('Amount')}
                htmlFor="recurring-amount"
                error={errors.amount}
            >
                <AmountInput
                    id="recurring-amount"
                    value={data.amount}
                    onChange={(amount) => setField('amount', amount)}
                    currencyCode={
                        account?.currency_code ??
                        accounts[0]?.currency_code ??
                        'USD'
                    }
                    commitOnChange
                />
            </Field>
            <div className="flex items-start justify-between gap-4">
                <div className="flex flex-col gap-1">
                    <Label htmlFor="recurring-ask-amount">
                        {__('Ask me for the amount first')}
                    </Label>
                    <span className="text-xs text-muted-foreground">
                        {__(
                            'For amounts that change. It waits for you instead of being recorded.',
                        )}
                    </span>
                </div>
                <Switch
                    id="recurring-ask-amount"
                    checked={data.ask_amount}
                    onCheckedChange={(checked) =>
                        setField('ask_amount', checked)
                    }
                />
            </div>
            <div className="grid grid-cols-2 gap-4">
                <Field
                    label={__('Account')}
                    htmlFor="recurring-account"
                    error={errors.account_id}
                >
                    <Select
                        value={account?.id ?? ''}
                        onValueChange={(value) => setField('account_id', value)}
                    >
                        <SelectTrigger id="recurring-account">
                            <SelectValue placeholder={__('Select account')} />
                        </SelectTrigger>
                        <SelectContent>
                            {accounts.map(({ id, name }) => (
                                <SelectItem key={id} value={id}>
                                    {name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </Field>
                <Field label={__('Category')} error={errors.category_id}>
                    <CategorySelect
                        value={data.category_id}
                        onValueChange={(value) =>
                            setField(
                                'category_id',
                                value === 'null' || value === '' ? null : value,
                            )
                        }
                        categories={categories}
                        placeholder={__('Select category')}
                    />
                </Field>
            </div>
        </>
    );
}

function RecurringForm({
    onClose,
    accounts,
    categories,
    series,
    onSaved,
}: FormProps) {
    const usable = filterTransactionalAccounts(accounts).filter(
        (account) => !account.banking_connection_id,
    );
    const form = useHttp<FormData>(initialData(series, usable));
    const fields: FieldsProps = {
        data: form.data,
        errors: form.errors,
        setField: form.setData as SetField,
    };
    const canSave =
        form.data.name.trim() !== '' &&
        form.data.amount > 0 &&
        usable.some(({ id }) => id === form.data.account_id);

    const save = () => {
        const options = {
            onSuccess: () => {
                onSaved();
                onClose();
            },
        };

        void orSayItFailed(
            series === null
                ? form.post(store.url(), options)
                : form.patch(update.url(series.id), options),
        );
    };

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                save();
            }}
            className="flex flex-col gap-5"
        >
            <DialogHeader>
                <DialogTitle>
                    {series === null
                        ? __('Add recurring')
                        : __('Edit recurring')}
                </DialogTitle>
                <DialogDescription>
                    {series === null
                        ? __(
                              'Set it up once and it is recorded on each due date.',
                          )
                        : __('Changes apply from the next date on.')}
                </DialogDescription>
            </DialogHeader>
            <TransactionFields
                {...fields}
                accounts={usable}
                categories={categories}
            />
            {usable.length === 0 && (
                <p className="text-sm text-muted-foreground">
                    {__('You need an account that is not connected to a bank.')}
                </p>
            )}
            <ScheduleFields {...fields} series={series} />
            <EndsFields {...fields} />
            <Field
                label={__('Notes')}
                htmlFor="recurring-notes"
                error={form.errors.notes}
            >
                <Textarea
                    id="recurring-notes"
                    rows={2}
                    value={form.data.notes ?? ''}
                    onChange={(event) =>
                        fields.setField('notes', event.target.value || null)
                    }
                />
            </Field>
            <DialogFooter>
                <Button type="button" variant="outline" onClick={onClose}>
                    {__('Cancel')}
                </Button>
                <Button type="submit" disabled={!canSave || form.processing}>
                    {__('Save')}
                </Button>
            </DialogFooter>
        </form>
    );
}

/** Setting up something that repeats, or changing it from its next date on. */
export function RecurringFormDialog({
    open,
    ...form
}: { open: boolean } & FormProps) {
    return (
        <Dialog open={open} onOpenChange={(next) => !next && form.onClose()}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
                <RecurringForm {...form} />
            </DialogContent>
        </Dialog>
    );
}
