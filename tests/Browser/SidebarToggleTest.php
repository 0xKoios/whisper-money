<?php

use App\Models\User;

use function Pest\Laravel\actingAs;

/**
 * The toggle sits in the sidebar it controls, beside the logo. Collapsed, the
 * sidebar opens over the page under the mouse, and the toggle pins it.
 */
it('opens over the page on hover, and the toggle pins it', function () {
    config(['subscriptions.enabled' => false]);
    actingAs(User::factory()->onboarded()->create());

    $page = visit('/dashboard')->resize(1440, 900);
    $panel = '[data-slot="sidebar-panel"]';
    $left = fn (string $selector): int => (int) $page->script(
        "Math.round(document.querySelector('{$selector}').getBoundingClientRect().left)"
    );
    $width = fn (): int => (int) $page->script(
        "Math.round(document.querySelector('{$panel}').getBoundingClientRect().width)"
    );

    $page->assertPresent("{$panel} [data-sidebar=\"trigger\"]")
        ->assertMissing('[data-testid="page-header"] [data-sidebar="trigger"]');

    $page->click('[data-sidebar="trigger"]')->hover('[data-testid="page-content"]')->wait(1);
    $collapsedLeft = $left('main');
    expect($width())->toBeLessThan(80)
        ->and($collapsedLeft)->toBeLessThan(80);

    $page->hover("{$panel} [data-sidebar=\"content\"]")->wait(1);
    expect($width())->toBe(242)
        ->and($left('main'))->toBe($collapsedLeft);

    $page->click('[data-sidebar="trigger"]')->hover('[data-testid="page-content"]')->wait(1);
    expect($width())->toBe(242)
        ->and($left('main'))->toBe(242);
    $page->assertNoJavaScriptErrors();
});

it('keeps the width its edge was given', function () {
    config(['subscriptions.enabled' => false]);
    actingAs(User::factory()->onboarded()->create());

    $page = visit('/dashboard')->resize(1440, 900);
    $handle = '[data-slot="sidebar-resize-handle"]';
    $mainLeft = fn (): int => (int) $page->script(
        "Math.round(document.querySelector('main').getBoundingClientRect().left)"
    );
    expect($mainLeft())->toBe(242);

    $page->keys($handle, ['ArrowRight', 'ArrowRight'])->wait(1);
    expect($mainLeft())->toBe(274);

    $page->navigate('/transactions')->wait(1);
    expect($mainLeft())->toBe(274);
    $page->assertNoJavaScriptErrors();
});
