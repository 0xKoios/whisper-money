<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('recurring_transactions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->uuid('space_id')->nullable()->index();
            $table->foreignUuid('account_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('category_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name');
            $table->text('notes')->nullable();
            $table->bigInteger('amount');
            $table->char('currency_code', 3);
            $table->string('frequency');
            $table->date('anchor_date');
            $table->unsignedInteger('next_period')->default(0);
            $table->date('ends_on')->nullable();
            $table->unsignedSmallInteger('installments_total')->nullable();
            $table->unsignedSmallInteger('next_installment')->nullable();
            $table->boolean('ask_amount')->default(false);
            $table->timestamp('paused_at')->nullable();
            $table->string('pause_reason')->nullable();
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('recurring_occurrences', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('recurring_transaction_id')->constrained()->cascadeOnDelete();
            $table->date('due_on');
            $table->unsignedSmallInteger('installment')->nullable();
            // The series as it was on that date: editing it later leaves the
            // dates that wait alone.
            $table->string('name');
            $table->bigInteger('amount');
            $table->foreignUuid('account_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignUuid('category_id')->nullable()->constrained()->nullOnDelete();
            $table->text('notes')->nullable();
            $table->string('status')->index();
            $table->foreignUuid('transaction_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();

            // What keeps a payment from being recorded twice.
            $table->unique(['recurring_transaction_id', 'due_on']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('recurring_occurrences');
        Schema::dropIfExists('recurring_transactions');
    }
};
