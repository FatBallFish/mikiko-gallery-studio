import { useEffect, useMemo, useState } from "react";
import { Trash2, Video as VideoIcon } from "lucide-react";
import type {
  AdminVideoConfiguration,
  ModelAccount,
  ModelAccountModel,
  VideoModelTest,
  VideoModelTestRequest,
} from "../../../shared/api-types";
import { adminApi } from "../../../shared/admin-api";
import { cn } from "../../../shared/classnames";
import {
  Badge,
  Button,
  Drawer,
  EmptyBlock,
  InlineFeedback,
  LoadingBlock,
  MetricStrip,
  Modal,
  PageHeader,
  RefreshIconButton,
} from "../components";
import { DataTable, FilterToolbar, ListPage, type ColumnDef } from "../ui/dataTable";
import { AdminCollapsibleSection, AdminNumberInput, AdminSearchInput, AdminSelect, AdminSwitch } from "../ui/adminPrimitives";
import { useBootstrapped } from "../ui/reactbits";
import {
  buildTaskAspectRatiosForModel,
  getVideoAdapterProfile,
  resolveVideoModelCapabilityRules,
  type EffectiveVideoModelRules,
  type VideoDurationMode,
} from "./providerCapabilityProfiles";
import {
  AdminMediaTabs,
  ChecklistField,
  FormSection,
  LedgerField,
  MultiSelectField,
  SwitchField,
  type AdminMediaAccountCounts,
} from "./AdminMediaTabs";
import { modelAccountMediaType, modelMediaType } from "./adminModelMedia";

import { videoArtifactHostSuggestions, videoArtifactHosts, videoArtifactHostsEnabled, normalizeVideoArtifactHost } from "./videoArtifactPolicy";

const videoTasks = [
  { value: "text_to_video", label: "文生视频" },
  { value: "image_to_video", label: "图生视频" },
  { value: "first_last_frame_to_video", label: "首尾帧生视频" },
  { value: "reference_to_video", label: "参考生视频" },
  { value: "video_edit", label: "视频编辑" },
  { value: "video_extend", label: "视频延长" },
] as const;

const durationOptions = ["4", "5", "8", "10", "12", "15"];
const resolutionOptions = ["480p", "720p", "768p", "1080p", "2k"];
const ratioOptions = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "adaptive"];
const audioOptions = [
  { value: "silent", label: "静音" },
  { value: "generated", label: "生成音频" },
];
const inputFormatOptions = ["jpg", "jpeg", "png", "webp", "bmp", "tiff", "gif", "heic", "heif"];

type AccountDraft = {
  row?: ModelAccount;
  name: string;
  adapter: "seedance" | "minimax" | "gasic" | "bailian";
  baseURL: string;
  apiKey: string;
  status: string;
  priority: number;
  weight: number;
  concurrency: number;
  timeout: number;
  artifactHosts: string[];
  artifactHostsEnabled: boolean;
};
type ModelDraft = {
  account: ModelAccount;
  row?: ModelAccountModel;
  modelCode: string;
  displayName: string;
  taskTypes: string[];
  durationMode: VideoDurationMode;
  durationMin: number;
  durationMax: number;
  durations: string[];
  resolutionDurations?: Record<string, number[]>;
  resolutions: string[];
  ratios: string[];
  audioModes: string[];
  providerMaxN: number;
  promptMaxRunes: number;
  inputFormats: string[];
  inputMaxMB: number;
  rateRows: Record<string, { primary: string; secondary: string }>;
  freeImageCount: number;
  extraImageCNY: string;
  validationStatus: "untested" | "verified";
  enabled: boolean;
  baseline?: string;
};
type DeleteTarget = { kind: "account"; account: ModelAccount } | { kind: "model"; account: ModelAccount; model: ModelAccountModel };
type VideoTestDraft = {
  account: ModelAccount;
  model: ModelAccountModel;
  taskType: string;
  prompt: string;
  duration: string;
  resolution: string;
  ratio: string;
  audio: boolean;
  inputs: Record<string, string>;
  test?: VideoModelTest;
  error?: string;
  submitting: boolean;
};

const adapterBadgeLabels: Record<string, string> = {
  seedance: "Seedance",
  minimax: "MiniMax",
  gasic: "GASIC 中转",
  bailian: "阿里百炼",
};

function adapterBadgeLabel(adapterType: string) {
  return adapterBadgeLabels[adapterType] ?? adapterType;
}

export function VideoProviderAccountsPanel({ onFeedback = () => undefined, counts, onAccountsChanged }: { onFeedback?: (title: string, detail?: string) => void; counts?: AdminMediaAccountCounts; onAccountsChanged?: () => void }) {
  const [accounts, setAccounts] = useState<ModelAccount[]>([]);
  const [models, setModels] = useState<Record<string, ModelAccountModel[]>>({});
  const [snapshot, setSnapshot] = useState<AdminVideoConfiguration | null>(null);
  const [query, setQuery] = useState("");
  const [modelAccountID, setModelAccountID] = useState("");
  const [accountDraft, setAccountDraft] = useState<AccountDraft | null>(null);
  const [modelDraft, setModelDraft] = useState<ModelDraft | null>(null);
  const [videoTest, setVideoTest] = useState<VideoTestDraft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [mutationError, setMutationError] = useState("");

  async function load(preferredID?: string) {
    setLoading(true);
    setError("");
    try {
      const [allAccounts, nextSnapshot] = await Promise.all([
        adminApi.listModelAccounts({ page_size: 100 }),
        adminApi.getVideoConfiguration(),
      ]);
      const nextAccounts = allAccounts.filter(
        (account) => modelAccountMediaType(account) === "video",
      );
      const entries = await Promise.all(
        nextAccounts.map(async (account) => {
          const accountModels = await adminApi.listModelAccountModels(account.id);
          return [
            String(account.id),
            accountModels.filter((model) => modelMediaType(model, account) === "video"),
          ] as const;
        }),
      );
      setAccounts(nextAccounts);
      setModels(Object.fromEntries(entries));
      setSnapshot(nextSnapshot);
      setModelAccountID((current) => {
        const wanted = preferredID || current;
        return nextAccounts.some((item) => String(item.id) === wanted)
          ? wanted
          : "";
      });
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  const filteredAccounts = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return accounts;
    return accounts.filter((account) => [
      account.name,
      account.adapter_type,
      account.base_url,
      account.status,
    ].some((value) => String(value ?? "").toLowerCase().includes(keyword)));
  }, [accounts, query]);

  const modelAccount = accounts.find((item) => String(item.id) === modelAccountID);
  const selectedModels = modelAccount ? (models[String(modelAccount.id)] ?? []) : [];
  const allModels = Object.values(models).flat();
  const enabledModels = allModels.filter((model) => model.enabled);
  const pendingModels = allModels.filter((model) => !modelReady(snapshot, model));
  const enabledAccounts = accounts.filter((account) => account.status === "enabled").length;
  const accountValidation = accountDraft ? validateAccountDraft(accountDraft) : {};
  const accountDirty = accountDraft ? accountDraftDirtyCount(accountDraft, accountDraft.row) : 0;
  const modelValidation = modelDraft ? validateModelDraft(modelDraft) : {};
  const modelDirty = modelDraft ? modelDraftDirtyCount(modelDraft) : 0;
  const activeVideoRules = modelDraft
    ? resolveVideoModelCapabilityRules(modelDraft.account.adapter_type, modelDraft.modelCode, modelDraft.taskTypes)
    : null;

  async function saveAccount() {
    if (!accountDraft) return;
    setBusy(true);
    setMutationError("");
    try {
      const input = {
        name: accountDraft.name,
        adapter_type: accountDraft.adapter,
        auth_type: "api_key",
        base_url: accountDraft.baseURL,
        credentials: accountDraft.apiKey
          ? { api_key: accountDraft.apiKey }
          : undefined,
        status: accountDraft.status,
        priority: accountDraft.priority,
        weight: accountDraft.weight,
        concurrency_limit: accountDraft.concurrency,
        timeout_ms: accountDraft.timeout,
        extra: {
          ...(accountDraft.row?.extra ?? {}),
          media_type: "video",
          video_artifact_hosts: accountDraft.artifactHosts,
          video_artifact_hosts_enabled: accountDraft.artifactHostsEnabled,
        },
      };
      const saved = accountDraft.row
        ? await adminApi.updateModelAccount(accountDraft.row.id, input)
        : await adminApi.createModelAccount(input);
      setAccountDraft(null);
      await load(String(saved.id));
      onAccountsChanged?.();
      onFeedback(accountDraft.row ? "视频账号已保存" : "视频账号已创建", saved.name);
    } catch (caught) {
      setMutationError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  async function saveModel() {
    if (!modelDraft) return;
    setBusy(true);
    setMutationError("");
    const wasModelOriginallyEnabled = Boolean(modelDraft.row?.enabled);
    const existingCapabilityBeforeSave = snapshot?.capabilities.find(
      (item) => modelDraft.row && String(item.account_model_id) === String(modelDraft.row.id),
    );
    const wasCapabilityOriginallyEnabled = Boolean(
      existingCapabilityBeforeSave?.enabled && existingCapabilityBeforeSave.validation_status === "verified",
    );
    let temporarilyDisabledModelId: string | number | null = null;
    let savedBaseInputSnapshot: Record<string, unknown> | null = null;
    let latestSavedCapabilityVersion = existingCapabilityBeforeSave?.capability_version ?? "";
    try {
      const rules = resolveVideoModelCapabilityRules(
        modelDraft.account.adapter_type,
        modelDraft.modelCode,
        modelDraft.taskTypes,
      );
      const effectiveProviderMaxN = rules.supportsNativeBatchN ? modelDraft.providerMaxN : 1;
      const effectiveAudioModes = rules.supportsAudioGeneration
        ? (modelDraft.audioModes.length ? modelDraft.audioModes : ["silent"])
        : ["silent"];
      const shouldEnable = modelDraft.enabled;
      const baseInput = {
        model_code: modelDraft.modelCode,
        display_name: modelDraft.displayName,
        task_types: modelDraft.taskTypes,
        base_resolution: [],
        quality: [],
        max_reference_image_count: modelDraft.taskTypes.includes("reference_to_video")
          ? Math.max(1, rules.maxRefImages)
          : modelDraft.taskTypes.includes("video_edit") && rules.maxRefImages > 0
            ? rules.maxRefImages
            : modelDraft.taskTypes.includes("first_last_frame_to_video")
              ? 2
              : modelDraft.taskTypes.includes("image_to_video")
                ? 1
                : 0,
        max_image_count: effectiveProviderMaxN,
        size_modes: [],
        supported_ratios: [],
        supported_pixel_sizes: [],
        supports_custom_ratio: false,
        supported_backgrounds: [],
        min_width: 0,
        max_width: 0,
        min_height: 0,
        max_height: 0,
        output_format: ["mp4"],
        supports_output_compression: false,
        supports_custom_size: false,
        moderation: [],
        cost_per_image: "0.00000",
        currency: "CNY",
        enabled: false,
        extra: { media_type: "video" },
      };
      const saved = modelDraft.row
        ? await adminApi.updateModelAccountModel(
            modelDraft.account.id,
            modelDraft.row.id,
            baseInput,
          )
        : await adminApi.createModelAccountModel(
            modelDraft.account.id,
            baseInput,
          );
      savedBaseInputSnapshot = baseInput;
      if (wasModelOriginallyEnabled) {
        temporarilyDisabledModelId = saved.id;
      }
      const discreteDurs = numberList(modelDraft.durations);
      const resDurRuleMap = modelDraft.resolutionDurations ?? rules.resolutionDurations;
      const resolutionDurationsPayload =
        resDurRuleMap && modelDraft.durationMode === "discrete"
          ? Object.fromEntries(
              modelDraft.resolutions.flatMap((res) => {
                const allowed = resDurRuleMap[res.toLowerCase()];
                if (!allowed?.length) return [];
                const intersected = allowed.filter((d) => discreteDurs.includes(d));
                const values = intersected.length ? intersected : allowed;
                return [[res, { values }]];
              }),
            )
          : undefined;
      const durationsSpec =
        modelDraft.durationMode === "range"
          ? {
              min: Math.round(modelDraft.durationMin),
              max: Math.round(modelDraft.durationMax),
              step: 1,
            }
          : { values: discreteDurs };
      const taskTypes = Object.fromEntries(
        modelDraft.taskTypes.map((task) => [
          task,
          {
            durations: durationsSpec,
            ...(resolutionDurationsPayload && Object.keys(resolutionDurationsPayload).length
              ? { resolution_durations: resolutionDurationsPayload }
              : {}),
            resolutions: [...modelDraft.resolutions],
            aspect_ratios: buildTaskAspectRatiosForModel(
              modelDraft.account.adapter_type,
              modelDraft.modelCode,
              task,
              modelDraft.ratios,
            ),
            audio_modes: [...effectiveAudioModes],
            ...videoTaskInputs(task, modelDraft, rules),
          },
        ]),
      );
      const existingCapability = snapshot?.capabilities.find(
        (item) => String(item.account_model_id) === String(saved.id),
      );
      const capabilityInput = {
        expected_version: existingCapability?.capability_version ?? "",
        capability_version: nextVersion(
          "video-cap",
          existingCapability?.capability_version,
        ),
        capability: {
          schema_version: 1,
          provider_native_max_n: effectiveProviderMaxN,
          prompt_max_runes: modelDraft.promptMaxRunes,
          task_types: taskTypes,
        },
        validation_status: "verified",
        enabled: false,
      };
      const savedCapability = await adminApi.saveVideoCapability(
        saved.id,
        capabilityInput,
      );
      latestSavedCapabilityVersion = savedCapability.capability_version;
      const existingRate = snapshot?.rate_cards
        .filter((item) => String(item.account_model_id) === String(saved.id))
        .sort((a, b) => b.rate_version - a.rate_version)[0];
      const resolutions = [...modelDraft.resolutions];
      if (modelDraft.account.adapter_type === "minimax") {
        await adminApi.saveVideoRateCard(saved.id, {
          pricing_schema: "minimax_h3_second_v1",
          expected_rate_version: existingRate?.rate_version ?? 0, enabled: shouldEnable,
          rate_config: {
            resolutions: Object.fromEntries(resolutions.map((resolution) => [resolution, {
              output_second_cny: modelDraft.rateRows[resolution]?.primary || "0",
              input_video_second_cny: modelDraft.rateRows[resolution]?.secondary || modelDraft.rateRows[resolution]?.primary || "0",
            }])),
            free_image_count: modelDraft.freeImageCount, extra_image_cny: modelDraft.extraImageCNY, input_audio_free: true,
          },
        });
      } else if (modelDraft.account.adapter_type === "bailian") {
        await adminApi.saveVideoRateCard(saved.id, {
          pricing_schema: "bailian_per_second_v1",
          expected_rate_version: existingRate?.rate_version ?? 0, enabled: shouldEnable,
          rate_config: { resolutions: Object.fromEntries(resolutions.map((resolution) => [resolution, {
            output_second_cny: modelDraft.rateRows[resolution]?.primary || "0",
            input_video_second_cny: modelDraft.rateRows[resolution]?.secondary || modelDraft.rateRows[resolution]?.primary || "0",
          }])) },
        });
      } else if (modelDraft.account.adapter_type === "gasic") {
        await adminApi.saveVideoRateCard(saved.id, {
          pricing_schema: "gasic_per_task_v1",
          expected_rate_version: existingRate?.rate_version ?? 0, enabled: shouldEnable,
          rate_config: {
            per_task_cny: modelDraft.rateRows["per_task"]?.primary || "2.00000",
          },
        });
      } else {
        await adminApi.saveVideoRateCard(saved.id, {
          pricing_schema: "seedance_token_v1",
          expected_rate_version: existingRate?.rate_version ?? 0, enabled: shouldEnable,
          rate_config: { resolutions: Object.fromEntries(resolutions.map((resolution) => [resolution, {
            without_input_video_million_tokens_cny: modelDraft.rateRows[resolution]?.primary || "0",
            with_input_video_million_tokens_cny:
              modelDraft.rateRows[resolution]?.secondary ||
              modelDraft.rateRows[resolution]?.primary ||
              "0",
          }])) },
        });
      }
      if (shouldEnable) {
        await adminApi.saveVideoCapability(saved.id, {
          ...capabilityInput,
          expected_version: savedCapability.capability_version,
          capability_version: nextVersion(
            "video-cap",
            savedCapability.capability_version,
          ),
          enabled: true,
        });
        await adminApi.updateModelAccountModel(
          modelDraft.account.id,
          saved.id,
          { ...baseInput, enabled: true },
        );
      }
      temporarilyDisabledModelId = null;
      setModelDraft(null);
      await load(String(modelDraft.account.id));
      onFeedback("视频真实模型已保存", `${modelDraft.account.name} · ${modelDraft.displayName || modelDraft.modelCode}`);
    } catch (caught) {
      if (temporarilyDisabledModelId !== null && savedBaseInputSnapshot && modelDraft.row) {
        try {
          if (wasCapabilityOriginallyEnabled && existingCapabilityBeforeSave) {
            await adminApi.saveVideoCapability(temporarilyDisabledModelId, {
              expected_version: latestSavedCapabilityVersion,
              capability_version: nextVersion("video-cap", latestSavedCapabilityVersion),
              capability: existingCapabilityBeforeSave.capability,
              validation_status: "verified",
              enabled: true,
            });
          }
          await adminApi.updateModelAccountModel(
            modelDraft.account.id,
            temporarilyDisabledModelId,
            { ...(savedBaseInputSnapshot as any), enabled: true },
          );
        } catch {
          // Preserve primary validation/API error below.
        }
      }
      setMutationError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setMutationError("");
    try {
      if (deleteTarget.kind === "account") {
        await adminApi.deleteModelAccount(deleteTarget.account.id);
      } else {
        await adminApi.deleteModelAccountModel(deleteTarget.account.id, deleteTarget.model.id);
      }
      const label = deleteTarget.kind === "account" ? deleteTarget.account.name : deleteTarget.model.model_code;
      const deletingAccount = deleteTarget.kind === "account";
      setDeleteTarget(null);
      await load();
      if (deletingAccount) onAccountsChanged?.();
      onFeedback("视频配置已删除", label);
    } catch (caught) {
      setMutationError(errorText(caught));
    } finally {
      setDeleting(false);
    }
  }

  useEffect(() => {
    const test = videoTest?.test;
    if (!test || ["succeeded", "failed", "cancelled"].includes(test.status))
      return undefined;
    const timer = window.setInterval(() => {
      void adminApi
        .getVideoModelTest(test.id)
        .then((next) => {
          setVideoTest((current) =>
            current && current.test?.id === next.id
              ? { ...current, test: next, error: undefined }
              : current,
          );
        })
        .catch((caught) => {
          setVideoTest((current) =>
            current && current.test?.id === test.id
              ? { ...current, error: errorText(caught) }
              : current,
          );
        });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [videoTest?.test?.id, videoTest?.test?.status]);

  function openVideoTest(account: ModelAccount, model: ModelAccountModel) {
    const taskType = model.task_types[0] || "text_to_video";
    const cap = capabilityFor(snapshot, model)?.capability as Record<string, unknown> | undefined;
    const taskCfg = cap && typeof cap.task_types === "object"
      ? ((cap.task_types as Record<string, unknown>)[taskType] as Record<string, unknown> | undefined)
      : undefined;
    const durs = stringOptions(taskCfg?.durations, getVideoAdapterProfile(account.adapter_type).durationOptions);
    const ress = stringOptions(taskCfg?.resolutions, getVideoAdapterProfile(account.adapter_type).resolutionOptions);
    const rats = stringOptions(taskCfg?.aspect_ratios, getVideoAdapterProfile(account.adapter_type).ratioOptions);
    const auds = stringOptions(taskCfg?.audio_modes, ["silent"]);
    setVideoTest({
      account,
      model,
      taskType,
      prompt: "A calm ocean at sunset, gentle camera push in, cinematic light.",
      duration: durs.includes("5") ? "5" : durs.includes("6") ? "6" : (durs[0] || "5"),
      resolution: ress[0] || "720p",
      ratio: rats[0] || "16:9",
      audio: auds.includes("generated") && !auds.includes("silent"),
      inputs: {},
      submitting: false,
    });
  }

  async function startVideoTest() {
    if (!videoTest) return;
    const prompt = videoTest.prompt.trim();
    if (!prompt) {
      setVideoTest({ ...videoTest, error: "请填写测试提示词。" });
      return;
    }
    const inputs = videoTestInputRoles(videoTest.taskType)
      .map((role) => ({
        role: role.role,
        media_type: role.mediaType,
        url: (videoTest.inputs[role.role] || "").trim(),
      }))
      .filter((input) => input.url);
    const missing = videoTestInputRoles(videoTest.taskType).find(
      (role) => !(videoTest.inputs[role.role] || "").trim(),
    );
    if (missing) {
      setVideoTest({
        ...videoTest,
        error: `请填写${missing.label}的可公开访问 URL。`,
      });
      return;
    }
    const request: VideoModelTestRequest = {
      model_id: Number(videoTest.model.id),
      prompt,
      task_type: videoTest.taskType,
      duration_seconds: Number(videoTest.duration) || 5,
      resolution: videoTest.resolution,
      aspect_ratio: videoTest.ratio,
      generate_audio: videoTest.audio,
      inputs,
    };
    setVideoTest({ ...videoTest, submitting: true, error: undefined, test: undefined });
    try {
      const test = await adminApi.startVideoModelTest(videoTest.account.id, request);
      setVideoTest((current) => current ? { ...current, test, submitting: false } : current);
    } catch (caught) {
      setVideoTest((current) => current ? { ...current, submitting: false, error: errorText(caught) } : current);
    }
  }

  const bootstrapped = useBootstrapped(loading);
  if (!bootstrapped && loading)
    return <LoadingBlock label="载入视频接入账号" />;
  if (error && !bootstrapped && !accounts.length)
    return <EmptyBlock title="视频接入账号载入失败" detail={error} action={<Button variant="primary" size="sm" onClick={() => void load()}>重试</Button>} />;

  const videoTestCapability = videoTest
    ? (capabilityFor(snapshot, videoTest.model)?.capability as Record<string, unknown> | undefined)
    : undefined;
  const videoTestTaskConfig = videoTest && videoTestCapability && typeof videoTestCapability.task_types === "object"
    ? ((videoTestCapability.task_types as Record<string, unknown>)[videoTest.taskType] as Record<string, unknown> | undefined)
    : undefined;
  const videoTestDurations = withCurrent(stringOptions(videoTestTaskConfig?.durations, ["4", "5", "8", "10", "12", "15"]), videoTest?.duration);
  const videoTestResolutions = withCurrent(stringOptions(videoTestTaskConfig?.resolutions, ["480p", "720p", "1080p"]), videoTest?.resolution);
  const videoTestRatios = withCurrent(stringOptions(videoTestTaskConfig?.aspect_ratios, ["16:9", "9:16", "1:1", "4:3", "3:4"]), videoTest?.ratio);

  return (
    <section className="a-page-stack" data-video-provider-accounts>
      <PageHeader
        eyebrow="Provider Accounts"
        title="接入账号"
        description="图片与视频账号分开维护。视频账号按适配器接入；任务类型、时长、分辨率、音频与厂商原生费率在真实模型配置中维护。"
        primaryAction={<Button variant="primary" size="sm" onClick={() => setAccountDraft(blankAccount())}>添加视频账号</Button>}
        secondaryActions={<RefreshIconButton label="刷新视频接入账号" refreshing={loading} onClick={() => void load()} />}
      />
      <AdminMediaTabs route="access-accounts" value="video" counts={counts} />
      {error ? <InlineFeedback tone="danger" message={error} /> : null}

      <MetricStrip
        metrics={[
          { label: "视频账号", value: String(accounts.length), trend: `${enabledAccounts} 启用 · ${accounts.length - enabledAccounts} 未启用`, tone: enabledAccounts ? "good" : "neutral" },
          { label: "视频真实模型", value: String(allModels.length), trend: "百炼 / 火山 / MiniMax 统一接入", tone: "neutral" },
          { label: "已启用模型", value: String(enabledModels.length), trend: "可直接绑定至视频路由候选", tone: "good" },
          { label: "待完善", value: String(pendingModels.length), trend: pendingModels.length ? "缺原生费率或未启用" : "全部就绪", tone: pendingModels.length ? "bad" : "good" },
        ]}
      />

      {!accounts.length ? (
        <section className="a-panel a-panel--pad"><EmptyBlock title="暂无视频账号" detail="新增 Seedance、MiniMax、Gasic 或阿里百炼账号后，再添加真实模型。" action={<Button variant="primary" size="sm" onClick={() => setAccountDraft(blankAccount())}>添加视频账号</Button>} /></section>
      ) : (
        <ListPage
          filters={(
            <FilterToolbar
              fields={[{
                key: "query",
                label: "搜索账号",
                primary: true,
                minWidth: "240px",
                maxWidth: "420px",
                control: (
                  <AdminSearchInput
                    value={query}
                    onValueChange={setQuery}
                    placeholder="输入账号名称 / 适配器 / Base URL..."
                    ariaLabel="搜索视频接入账号"
                  />
                ),
              }]}
              resultSummary={`共 ${accounts.length} 个视频账号 · 当前显示 ${filteredAccounts.length} 个`}
            />
          )}
        >
          <DataTable
            className="cfg-account-table"
            minWidth={960}
            columns={videoAccountColumns({
              models,
              onEdit: (account) => { setMutationError(""); setAccountDraft(editAccount(account)); },
              onConfigureModels: (account) => setModelAccountID(String(account.id)),
              onDelete: (account) => { setMutationError(""); setDeleteTarget({ kind: "account", account }); },
            })}
            rows={filteredAccounts}
            rowKey={(account) => account.id}
            empty={<EmptyBlock variant="inline" title="未找到视频账号" detail="换一个账号名称、适配器或 Base URL 关键词再试。" />}
          />
        </ListPage>
      )}

      {accountDraft ? (
        <Drawer
          wide
          title={accountDraft.row ? "编辑视频接入账号" : "新增视频接入账号"}
          description={`${accountDraft.name || "新账号"} · ${adapterBadgeLabel(accountDraft.adapter)}`}
          headerAside={<span className={cn("a-badge", accountDraft.status === "enabled" ? "a-badge--ok" : "a-badge--warn")}><i />{accountDraft.status === "enabled" ? "启用" : "停用"}</span>}
          onClose={() => setAccountDraft(null)}
          footer={<>
            <span className={cn("a-badge", Object.keys(accountValidation).length ? "a-badge--bad" : accountDirty ? "a-badge--warn" : "a-badge--ok")}><i />{Object.keys(accountValidation).length ? `${Object.keys(accountValidation).length} 项校验未通过` : accountDirty ? `${accountDirty} 项未保存` : "未修改"}</span>
            <div style={{ flex: 1 }} />
            {accountDraft.row ? <Button variant="danger" size="sm" disabled={busy} onClick={() => { setMutationError(""); setDeleteTarget({ kind: "account", account: accountDraft.row! }) }}>删除账号</Button> : null}
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAccountDraft(null)}>取消</Button>
            <Button variant="primary" size="sm" disabled={busy || Object.keys(accountValidation).length > 0} onClick={() => void saveAccount()}>{busy ? "保存中..." : "保存账号"}</Button>
          </>}
        >
          {mutationError ? <InlineFeedback tone="danger" message={mutationError} /> : null}
          <form className="a-form" onSubmit={(event) => event.preventDefault()}>
            <FormSection index={1} title="核心连接与密钥" description="选择对应厂商适配器后自动推荐标准 Base URL；调度与结果域名白名单已折叠至高级设置。">
              <div className="a-form__pair">
                <LedgerField label="账号名称" required error={accountValidation.name}>
                  <input className="a-input" value={accountDraft.name} placeholder="例如：阿里百炼 · 视频主账号" onChange={(event) => setAccountDraft({ ...accountDraft, name: event.target.value })} />
                </LedgerField>
                <LedgerField label="适配器" hint="Seedance 按百万 Token、MiniMax/百炼按秒、Gasic 按次计费。">
                  <AdminSelect
                    ariaLabel="视频厂商适配器"
                    value={accountDraft.adapter}
                    options={[
                      { value: "bailian", label: "阿里百炼 (HappyWan / 万相 3.0 ~ 2.1)" },
                      { value: "seedance", label: "字节火山方舟 (Seedance 2.6 ~ 1.0)" },
                      { value: "minimax", label: "MiniMax 海螺 (H3 全系 / Hailuo V1)" },
                      { value: "gasic", label: "GASIC 聚合中转" },
                    ]}
                    onValueChange={(next) => {
                      const nextAdapter = next as AccountDraft["adapter"];
                      const prevDefault = getVideoAdapterProfile(accountDraft.adapter).defaultBaseUrl;
                      const nextDefault = getVideoAdapterProfile(nextAdapter).defaultBaseUrl;
                      const shouldFill = !accountDraft.row && (!accountDraft.baseURL.trim() || accountDraft.baseURL.trim() === prevDefault);
                      setAccountDraft({
                        ...accountDraft,
                        adapter: nextAdapter,
                        baseURL: shouldFill ? nextDefault : accountDraft.baseURL,
                      });
                    }}
                  />
                </LedgerField>
              </div>
              <LedgerField label="Base URL" required error={accountValidation.baseURL} hint={getVideoAdapterProfile(accountDraft.adapter).baseUrlHint}>
                <input
                  className="a-input"
                  value={accountDraft.baseURL}
                  onChange={(event) => setAccountDraft({ ...accountDraft, baseURL: event.target.value })}
                  placeholder={getVideoAdapterProfile(accountDraft.adapter).defaultBaseUrl}
                  style={{ fontFamily: "var(--font-admin-mono)", fontSize: 12.5 }}
                />
              </LedgerField>
              <LedgerField label="API Key" hint={accountDraft.row ? "密钥只写不读，留空表示保持现有密钥不变。" : "首次创建账号时必须填写 API Key。"}>
                <input className="a-input" type="password" value={accountDraft.apiKey} onChange={(event) => setAccountDraft({ ...accountDraft, apiKey: event.target.value })} placeholder={accountDraft.row ? "已配置 · 留空保持不变" : "sk-..."} />
              </LedgerField>
              <SwitchField label="启用该账号" checked={accountDraft.status === "enabled"} onChange={(checked) => setAccountDraft({ ...accountDraft, status: checked ? "enabled" : "disabled" })} hint="停用后不再向该账号调度新的视频任务。" />
            </FormSection>

            <FormSection index={2} title="高级调度与结果安全策略" description="常规接入保持默认即可；系统内置 HTTPS 与公网地址校验。">
              <AdminCollapsibleSection
                title="高级调度参数与结果域名白名单（默认已最优）"
                summary={`优先级 ${accountDraft.priority} · 权重 ${accountDraft.weight} · 并发 ${accountDraft.concurrency} · 超时 ${Math.round(accountDraft.timeout / 1000)}s${accountDraft.artifactHostsEnabled ? " · 已开启域名白名单" : ""}`}
                defaultOpen={Boolean(accountValidation.priority || accountValidation.weight || accountValidation.concurrency || accountValidation.timeout || accountValidation.artifactHosts || accountDraft.artifactHostsEnabled)}
              >
                <div className="a-form__pair">
                  <LedgerField label="优先级" hint="仅支持非负整数；数值越小越优先调度。" error={accountValidation.priority}>
                    <AdminNumberInput mode="integer" value={accountDraft.priority} onValueChange={(v) => setAccountDraft({ ...accountDraft, priority: Number(v || 0) })} />
                  </LedgerField>
                  <LedgerField label="权重" hint="仅支持非负整数；同优先级内按权重分配流量。" error={accountValidation.weight}>
                    <AdminNumberInput mode="integer" value={accountDraft.weight} onValueChange={(v) => setAccountDraft({ ...accountDraft, weight: Number(v || 0) })} />
                  </LedgerField>
                </div>
                <div className="a-form__pair">
                  <LedgerField label="并发上限" hint="同一时刻允许向该视频账号并发投递的最大生成任务数。" error={accountValidation.concurrency}>
                    <AdminNumberInput mode="integer" value={accountDraft.concurrency} onValueChange={(v) => setAccountDraft({ ...accountDraft, concurrency: Number(v || 0) })} />
                  </LedgerField>
                  <LedgerField label="超时（毫秒）" hint="单次请求上游提交或轮询接口的 HTTP 超时阈值，视频建议 300000ms（5 分钟）。" error={accountValidation.timeout}>
                    <AdminNumberInput mode="integer" suffix="ms" value={accountDraft.timeout} onValueChange={(v) => setAccountDraft({ ...accountDraft, timeout: Number(v || 0) })} />
                  </LedgerField>
                </div>
                <SwitchField label="启用结果文件域名白名单" checked={accountDraft.artifactHostsEnabled} onChange={(artifactHostsEnabled) => setAccountDraft({ ...accountDraft, artifactHostsEnabled })} hint="开启后仅允许下载白名单域名返回的视频结果，防止 SSRF 风险。" />
                {accountDraft.artifactHostsEnabled ? (
                  <MultiSelectField
                    label="结果文件域名白名单"
                    hint="仅精确匹配域名，不含协议或通配符。"
                    values={accountDraft.artifactHosts}
                    options={videoArtifactHostSuggestions}
                    onChange={(artifactHosts) => setAccountDraft({ ...accountDraft, artifactHosts })}
                    normalize={normalizeVideoArtifactHost}
                    customPlaceholder="添加自定义结果域名"
                    placeholder="选择建议或添加多个自定义域名"
                    error={accountValidation.artifactHosts}
                    allowCustom
                  />
                ) : null}
              </AdminCollapsibleSection>
            </FormSection>
          </form>
        </Drawer>
      ) : null}

      {modelAccount ? (
        <Drawer
          wide
          title="视频模型配置"
          description={`${modelAccount.name} · ${selectedModels.length} 个视频真实模型 · ${adapterBadgeLabel(modelAccount.adapter_type)}`}
          headerAside={<span className={cn("a-badge", modelAccount.status === "enabled" ? "a-badge--ok" : "a-badge--warn")}><i />{modelAccount.status === "enabled" ? "账号启用中" : "账号未启用"}</span>}
          onClose={() => { if (modelDraft) return; setModelAccountID(""); }}
          footer={<><Button variant="ghost" size="sm" onClick={() => { setModelAccountID(""); setModelDraft(null); }}>关闭</Button><div style={{ flex: 1 }} /><Button variant="primary" size="sm" onClick={() => { setMutationError(""); setModelDraft(blankModel(modelAccount)); }}>添加视频模型</Button></>}
        >
          <div className="aa-summary">
            <div><span>视频模型</span><strong>{selectedModels.length} 个</strong></div>
            <div><span>已启用</span><strong>{selectedModels.filter((model) => model.enabled).length} 个</strong></div>
            <div><span>支持任务</span><strong>{getVideoAdapterProfile(modelAccount.adapter_type).supportedTaskTypes.length} 种</strong></div>
            <div><span>待完善</span><strong>{selectedModels.filter((model) => !modelReady(snapshot, model)).length} 个</strong></div>
          </div>
          <div className="a-section-title" style={{ marginBottom: 0 }}>
            <div><h3 style={{ fontSize: 15 }}>视频真实模型</h3><p>已根据所属平台与型号自动过滤有效参数；点击编辑可一键套用官方预设并维护原生费率。</p></div>
          </div>
          {!selectedModels.length ? (
            <div className="aa-empty"><strong>暂无视频真实模型</strong><p>为当前账号添加视频模型，支持一键加载官方型号能力与参考费率。</p><Button variant="primary" size="sm" onClick={() => { setMutationError(""); setModelDraft(blankModel(modelAccount)); }}>添加视频模型</Button></div>
          ) : (
            <div className="aa-model-grid">
              {selectedModels.map((model) => {
                const rate = latestRate(snapshot, model);
                return (
                  <article key={String(model.id)} className="aa-model">
                    <div className="aa-model__copy">
                      <strong>{model.display_name || model.model_code} <span className={cn("a-badge", modelReady(snapshot, model) ? "a-badge--ok" : "a-badge--warn")} style={{ marginLeft: 6 }}><i />{modelReady(snapshot, model) ? "可用" : "停用"}</span></strong>
                      <span>{model.model_code} · {model.task_types.map(videoTaskLabel).join(" / ") || "未配置任务类型"}</span>
                      <div className="aa-model__tags">
                        {rate ? <span className="a-badge">费率 v{rate.rate_version} · {rate.currency}</span> : <span className="a-badge a-badge--warn">缺原生费率</span>}
                        {model.enabled ? <span className="a-badge a-badge--ok">已启用</span> : <span className="a-badge">已停用</span>}
                      </div>
                    </div>
                    <div className="aa-model__actions">
                      <button className="a-row-btn a-row-btn--primary" type="button" onClick={() => { setMutationError(""); setModelDraft(editModel(modelAccount, model, snapshot)); }}>编辑</button>
                      <button className="a-row-btn" type="button" onClick={() => { setMutationError(""); openVideoTest(modelAccount, model); }}>测试</button>
                      <button className="a-row-btn a-row-btn--danger" type="button" onClick={() => { setMutationError(""); setDeleteTarget({ kind: "model", account: modelAccount, model }); }}>删除</button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <div className="a-banner a-banner--info">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5h.01" /></svg>
            <div><strong style={{ fontSize: 13 }}>视频模型不配置图片侧能力</strong><div className="a-hint">质量、尺寸模式、支持背景、输出压缩、输出格式与审核等级只属于图片模型；视频模型使用任务类型、时长、分辨率、比例、音频和输入格式。</div></div>
          </div>
        </Drawer>
      ) : null}

      {modelDraft ? (
        <Drawer
          stacked={Boolean(modelAccount)}
          wide
          title="视频真实模型配置"
          description={`${modelDraft.account.name} · ${modelDraft.displayName || "新增视频模型"}${modelDraft.modelCode ? ` · ${modelDraft.modelCode}` : ""}`}
          headerAside={<span className={cn("a-badge", modelDraft.enabled ? "a-badge--ok" : "a-badge--warn")}><i />{modelDraft.enabled ? "可用" : "停用"}</span>}
          onClose={() => setModelDraft(null)}
          footer={<>
            <span className={cn("a-badge", Object.keys(modelValidation).length ? "a-badge--bad" : modelDirty ? "a-badge--warn" : "a-badge--ok")}><i />{Object.keys(modelValidation).length ? `${Object.keys(modelValidation).length} 项校验未通过` : modelDirty ? `${modelDirty} 项未保存` : "未修改"}</span>
            <div style={{ flex: 1 }} />
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setModelDraft(null)}>取消</Button>
            <Button variant="primary" size="sm" disabled={busy || Object.keys(modelValidation).length > 0} onClick={() => void saveModel()}>{busy ? "保存中..." : "保存模型、能力和费率"}</Button>
          </>}
        >
          {mutationError ? <InlineFeedback tone="danger" message={mutationError} /> : null}
          <div className="a-banner a-banner--info">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5h.01" /></svg>
            <div>
              <strong style={{ fontSize: 13 }}>{getVideoAdapterProfile(modelDraft.account.adapter_type).label}</strong>
              <div className="a-hint">{getVideoAdapterProfile(modelDraft.account.adapter_type).capabilityBanner}</div>
            </div>
          </div>
          <form className="a-form" onSubmit={(event) => event.preventDefault()}>
            <FormSection index={1} title="模型标识与官方一键预设" description="只展示当前视频厂商实际支持的任务类型，选择官方预设可一键填齐时长、分辨率、音频与原生费率。">
              {getVideoAdapterProfile(modelDraft.account.adapter_type).presets.length ? (
                <LedgerField label="官方视频型号一键预设" hint="基于官方文档整理，选择后自动匹配该型号的任务类型、支持时长、分辨率、比例及参考人民币费率。">
                  <AdminSelect
                    ariaLabel="官方视频型号一键预设"
                    value={getVideoAdapterProfile(modelDraft.account.adapter_type).presets.some((p) => p.code === modelDraft.modelCode) ? modelDraft.modelCode : ""}
                    placeholder="选择官方视频型号一键自动配置..."
                    options={getVideoAdapterProfile(modelDraft.account.adapter_type).presets.map((preset) => ({
                      value: preset.code,
                      label: `${preset.displayName} (${preset.code})`,
                      description: preset.description,
                    }))}
                    onValueChange={(code) => {
                      const preset = getVideoAdapterProfile(modelDraft.account.adapter_type).presets.find((p) => p.code === code);
                      if (!preset) return;
                      setModelDraft({
                        ...modelDraft,
                        modelCode: preset.code,
                        displayName: preset.displayName,
                        taskTypes: [...preset.taskTypes],
                        durationMode: preset.durationMode ?? "discrete",
                        durationMin: preset.durationMin ?? 2,
                        durationMax: preset.durationMax ?? 15,
                        durations: [...preset.durations],
                        resolutionDurations: preset.resolutionDurations ? { ...preset.resolutionDurations } : undefined,
                        resolutions: [...preset.resolutions],
                        ratios: [...preset.ratios],
                        audioModes: [...preset.audioModes],
                        providerMaxN: preset.providerMaxN,
                        promptMaxRunes: preset.promptMaxRunes,
                        inputFormats: [...preset.inputFormats],
                        inputMaxMB: preset.inputMaxMB,
                        rateRows: { ...preset.rateRows },
                        freeImageCount: preset.freeImageCount ?? modelDraft.freeImageCount,
                        extraImageCNY: preset.extraImageCNY ?? modelDraft.extraImageCNY,
                        validationStatus: "verified",
                        enabled: true,
                      });
                    }}
                  />
                </LedgerField>
              ) : null}
              <div className="a-form__pair">
                <LedgerField label="模型代码" required hint="请求上游视频 API 时传递的精确 model 参数（如 happywan-prime、doubao-seedance-2-5-260628、MiniMax-H3-Max）。" error={modelValidation.modelCode}>
                  <input
                    className="a-input"
                    value={modelDraft.modelCode}
                    placeholder="例如：happywan-prime"
                    onChange={(event) => {
                      const nextCode = event.target.value;
                      const nextRules = resolveVideoModelCapabilityRules(modelDraft.account.adapter_type, nextCode, modelDraft.taskTypes);
                      const filteredTasks = modelDraft.taskTypes.filter((t) => nextRules.supportedTaskTypes.includes(t));
                      setModelDraft({
                        ...modelDraft,
                        modelCode: nextCode,
                        taskTypes: filteredTasks.length ? filteredTasks : [nextRules.supportedTaskTypes[0] ?? "text_to_video"],
                        durationMode: !modelDraft.row ? nextRules.defaultDurationMode : modelDraft.durationMode,
                        durationMin: !modelDraft.row ? nextRules.minDurationBound : modelDraft.durationMin,
                        durationMax: !modelDraft.row ? nextRules.maxDurationBound : modelDraft.durationMax,
                        resolutionDurations: nextRules.resolutionDurations,
                        audioModes: nextRules.supportsAudioGeneration ? modelDraft.audioModes : ["silent"],
                      });
                    }}
                    style={{ fontFamily: "var(--font-admin-mono)" }}
                  />
                </LedgerField>
                <LedgerField label="展示名称" hint="管理后台与路由候选列表中显示的友好名称，不影响实际请求参数。">
                  <input className="a-input" value={modelDraft.displayName} placeholder="管理端与候选列表展示名称" onChange={(event) => setModelDraft({ ...modelDraft, displayName: event.target.value })} />
                </LedgerField>
              </div>
              {activeVideoRules?.modelCapabilityNote ? (
                <div className="rounded-lg border border-[var(--a-line)] bg-[var(--a-surface-2)] px-3 py-2 text-xs text-[var(--a-ink-2)]">
                  {activeVideoRules.modelCapabilityNote}
                </div>
              ) : null}
              <ChecklistField
                label="任务类型（已按当前厂商与型号能力过滤）"
                hint="勾选该模型可承接的视频生成任务模式；仅纯文生视频型号不会展示图片输入限制，不含视频参考的任务不会展示输入视频费率列。"
                values={modelDraft.taskTypes}
                options={videoTasks
                  .filter((task) => (activeVideoRules?.supportedTaskTypes ?? getVideoAdapterProfile(modelDraft.account.adapter_type).supportedTaskTypes).includes(task.value))
                  .map((task) => ({ value: task.value, label: task.label }))}
                onChange={(taskTypes) => setModelDraft({ ...modelDraft, taskTypes })}
                error={modelValidation.taskTypes}
              />
              <SwitchField
                label="启用该视频模型"
                checked={modelDraft.enabled}
                onChange={(checked) =>
                  setModelDraft({
                    ...modelDraft,
                    enabled: checked,
                    validationStatus: "verified",
                  })
                }
                hint="开启后立即可在路由模型中作为真实候选参与视频生成调度。"
              />
            </FormSection>

            <FormSection index={2} title="视频规格与输入边界微调（可选）" description="已按当前平台与型号自动隐藏不适用项，选择官方预设后常规接入无需逐项修改。">
              <AdminCollapsibleSection
                title="展开微调时长、分辨率、画幅比例与输入限制"
                summary={`时长 ${modelDraft.durationMode === "range" ? `${modelDraft.durationMin}~${modelDraft.durationMax}s (连续整数)` : `${modelDraft.durations.join("/")}s`} · 分辨率 ${modelDraft.resolutions.join("/")} · 比例 ${modelDraft.ratios.join("/")} · ${activeVideoRules?.supportsAudioGeneration ? `音频 ${modelDraft.audioModes.join("/")}` : "仅静音"}`}
                defaultOpen={Boolean(modelValidation.durations || modelValidation.resolutions || modelValidation.ratios || modelValidation.audioModes || modelValidation.providerMaxN || modelValidation.promptMaxRunes || modelValidation.inputFormats || modelValidation.inputMaxMB)}
              >
                <div className="a-form__pair">
                  <LedgerField
                    label="时长配置模式"
                    hint="All-in-One 与新一代模型（如 HappyWan 2~45s、万相 3.0 / Seedance 2.6 & 2.5 4~30s、MiniMax H3 4~15s）支持连续整数秒区间；早期型号使用固定离散档位。"
                  >
                    <AdminSelect
                      ariaLabel="时长配置模式"
                      value={modelDraft.durationMode}
                      options={[
                        { value: "range", label: "连续整数秒区间（如 2~45s / 4~30s / 4~15s）" },
                        { value: "discrete", label: "固定离散档位（如 6s/10s / 5s/10s）" },
                      ]}
                      onValueChange={(nextMode) =>
                        setModelDraft({
                          ...modelDraft,
                          durationMode: nextMode as VideoDurationMode,
                        })
                      }
                    />
                  </LedgerField>
                  <MultiSelectField
                    label="支持分辨率"
                    hint="该模型支持的输出清晰度档位（如 480p / 720p / 768p / 1080p / 2k / 4k）；下方原生费率表会随此处勾选档位自动同步。"
                    values={modelDraft.resolutions}
                    options={activeVideoRules?.resolutionOptions ?? getVideoAdapterProfile(modelDraft.account.adapter_type).resolutionOptions}
                    onChange={(resolutions) => setModelDraft({ ...modelDraft, resolutions, rateRows: ensureRateRows(modelDraft.rateRows, resolutions) })}
                    customPlaceholder="自定义分辨率"
                    error={modelValidation.resolutions}
                  />
                </div>
                {modelDraft.durationMode === "range" ? (
                  <div className="a-form__pair">
                    <LedgerField
                      label="最短时长（秒）"
                      hint={`当前型号建议下界 ${activeVideoRules?.minDurationBound ?? 2} 秒（例如 HappyWan/万相 为 2s，Seedance/H3 为 4s，H3-Max 为 5s）。`}
                      error={modelValidation.durations}
                    >
                      <AdminNumberInput
                        mode="integer"
                        suffix="秒"
                        value={modelDraft.durationMin}
                        onValueChange={(v) =>
                          setModelDraft({
                            ...modelDraft,
                            durationMin: Math.max(1, Number(v) || 1),
                          })
                        }
                      />
                    </LedgerField>
                    <LedgerField
                      label="最长时长（秒）"
                      hint={`当前型号官方上界 ${activeVideoRules?.maxDurationBound ?? 45} 秒（保存后用户端支持该区间内任意整数秒无级调节）。`}
                    >
                      <AdminNumberInput
                        mode="integer"
                        suffix="秒"
                        value={modelDraft.durationMax}
                        onValueChange={(v) =>
                          setModelDraft({
                            ...modelDraft,
                            durationMax: Math.max(1, Number(v) || 1),
                          })
                        }
                      />
                    </LedgerField>
                  </div>
                ) : (
                  <MultiSelectField
                    label="支持时长（秒）"
                    hint={
                      activeVideoRules?.resolutionDurations
                        ? "该模型启用离散时长档位（已自动附加官方分辨率时长约束：如 Hailuo V1 在 768P 支持 6s/10s，1080P 仅开放 6s）。"
                        : "该模型上游允许生成的固定视频时长枚举；仅勾选值在用户端开放。"
                    }
                    values={modelDraft.durations}
                    options={activeVideoRules?.durationOptions ?? getVideoAdapterProfile(modelDraft.account.adapter_type).durationOptions}
                    onChange={(durations) => setModelDraft({ ...modelDraft, durations })}
                    customPlaceholder="自定义时长（整数秒）"
                    error={modelValidation.durations}
                  />
                )}
                <div className="a-form__pair">
                  <MultiSelectField
                    label="支持比例"
                    hint="允许用户选择的视频画面宽高比；字节火山 Seedance 额外支持 adaptive（根据首帧图片比例自适应画幅）。"
                    values={modelDraft.ratios}
                    options={activeVideoRules?.ratioOptions ?? getVideoAdapterProfile(modelDraft.account.adapter_type).ratioOptions}
                    onChange={(ratios) => setModelDraft({ ...modelDraft, ratios })}
                    customPlaceholder="自定义比例"
                    normalize={normalizeRatio}
                    error={modelValidation.ratios}
                  />
                  {activeVideoRules?.supportsAudioGeneration ? (
                    <MultiSelectField
                      label="音频模式"
                      hint="silent 为纯画面静音输出；generated 为模型原生音画同生（同步生成环境音、配乐或角色台词语音）。"
                      values={modelDraft.audioModes}
                      options={activeVideoRules.audioOptions}
                      onChange={(audioModes) => setModelDraft({ ...modelDraft, audioModes })}
                      customPlaceholder="自定义音频模式"
                      error={modelValidation.audioModes}
                      allowCustom={false}
                    />
                  ) : (
                    <LedgerField label="音频能力" hint="当前型号（如海螺 Hailuo V1 系列或早期静音模型）上游仅输出无声视频，系统已自动锁定为静音（silent）。">
                      <div className="flex h-[36px] items-center rounded-lg border border-[var(--a-line)] bg-[var(--a-surface-2)] px-3 text-xs text-[var(--a-ink-2)]">
                        仅支持静音视频输出（已自动锁定）
                      </div>
                    </LedgerField>
                  )}
                </div>
                <div className="a-form__pair">
                  <LedgerField
                    label="提示词最大字符数"
                    hint="平台在提交上游前校验的提示词长度上限（海螺 H3 系列支持最高 7000 字，百炼 / 火山 / Hailuo 建议 2000 字）。"
                    error={modelValidation.promptMaxRunes}
                  >
                    <AdminNumberInput mode="integer" suffix="字符" value={modelDraft.promptMaxRunes} onValueChange={(v) => setModelDraft({ ...modelDraft, promptMaxRunes: Math.max(0, Number(v) || 0) })} />
                  </LedgerField>
                  {activeVideoRules?.hasImageInputs ? (
                    <LedgerField
                      label="单张参考图体积上限"
                      hint="用户上传首帧、尾帧或参考图片时允许的单个文件最大体积（MB），超限将在前端与网关提前友好拦截。"
                      error={modelValidation.inputMaxMB}
                    >
                      <AdminNumberInput mode="integer" suffix="MB" value={modelDraft.inputMaxMB} onValueChange={(v) => setModelDraft({ ...modelDraft, inputMaxMB: Math.max(1, Number(v) || 1) })} />
                    </LedgerField>
                  ) : null}
                  {activeVideoRules?.supportsNativeBatchN ? (
                    <LedgerField
                      label="上游单次并发条数（n）"
                      hint="上游单次 API 请求原生支持并发返回的视频条数；主流异步视频接口均为单次 1 条，用户多条请求由平台自动并发拆分。"
                      error={modelValidation.providerMaxN}
                    >
                      <AdminNumberInput mode="integer" value={modelDraft.providerMaxN} onValueChange={(v) => setModelDraft({ ...modelDraft, providerMaxN: Math.min(10, Math.max(1, Number(v) || 1)) })} />
                    </LedgerField>
                  ) : null}
                </div>
                {activeVideoRules?.hasImageInputs ? (
                  <MultiSelectField
                    label="允许的输入图片格式"
                    hint="该模型上游接口支持解析的首尾帧/参考图文件格式白名单（如海螺 H3 额外支持苹果 HEIC/HEIF，常规模型支持 JPG/PNG/WebP）。"
                    values={modelDraft.inputFormats}
                    options={activeVideoRules.inputFormatOptions}
                    onChange={(inputFormats) => setModelDraft({ ...modelDraft, inputFormats: inputFormats.map((item) => item.toLowerCase()) })}
                    customPlaceholder="自定义输入格式"
                    normalize={(value) => value.trim().toLowerCase()}
                    error={modelValidation.inputFormats}
                  />
                ) : null}
              </AdminCollapsibleSection>
            </FormSection>

            <FormSection index={3} title="厂商上游真实成本费率（CNY）" description={`填写供应商实际向平台收取的进货成本（${adapterRateHint(modelDraft.account.adapter_type)}）；对外向用户收取的售价倍率或自定义销售单价请在「路由模型 → 视频报价」中独立配置。`}>
              {modelValidation.rates ? <InlineFeedback tone="danger" message={modelValidation.rates} /> : null}
              <div className="cfg-scroll-x">
                <table className="a-table" style={{ minWidth: activeVideoRules?.hasVideoInputs ? 620 : 420 }}>
                  <thead>
                    <tr>
                      <th>分辨率</th>
                      <th className="is-num">{primaryRateLabel(modelDraft.account.adapter_type)}</th>
                      {modelDraft.account.adapter_type !== "gasic" && activeVideoRules?.hasVideoInputs ? (
                        <th className="is-num">{secondaryRateLabel(modelDraft.account.adapter_type)}</th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {modelDraft.account.adapter_type === "gasic" ? (
                      <tr>
                        <td>按次固定计费</td>
                        <td className="is-num"><AdminNumberInput size="sm" mode="decimal" className="cfg-table-input" value={modelDraft.rateRows["per_task"]?.primary ?? ""} onValueChange={(val) => setModelDraft({ ...modelDraft, rateRows: { ...modelDraft.rateRows, per_task: { primary: val, secondary: "" } } })} /></td>
                      </tr>
                    ) : modelDraft.resolutions.length ? modelDraft.resolutions.map((resolution) => (
                      <tr key={resolution}>
                        <td className="a-mono">{resolution}</td>
                        <td className="is-num">
                          <AdminNumberInput
                            size="sm"
                            mode="decimal"
                            className="cfg-table-input"
                            value={modelDraft.rateRows[resolution]?.primary ?? ""}
                            onValueChange={(val) =>
                              setModelDraft({
                                ...modelDraft,
                                rateRows: {
                                  ...modelDraft.rateRows,
                                  [resolution]: {
                                    primary: val,
                                    secondary: activeVideoRules?.hasVideoInputs
                                      ? (modelDraft.rateRows[resolution]?.secondary || val)
                                      : val,
                                  },
                                },
                              })
                            }
                          />
                        </td>
                        {activeVideoRules?.hasVideoInputs ? (
                          <td className="is-num">
                            <AdminNumberInput
                              size="sm"
                              mode="decimal"
                              className="cfg-table-input"
                              value={modelDraft.rateRows[resolution]?.secondary ?? ""}
                              onValueChange={(val) =>
                                setModelDraft({
                                  ...modelDraft,
                                  rateRows: {
                                    ...modelDraft.rateRows,
                                    [resolution]: {
                                      primary: modelDraft.rateRows[resolution]?.primary ?? "",
                                      secondary: val,
                                    },
                                  },
                                })
                              }
                            />
                          </td>
                        ) : null}
                      </tr>
                    )) : <tr><td colSpan={activeVideoRules?.hasVideoInputs ? 3 : 2}><span className="a-hint">请先选择支持分辨率，再填写原生费率。</span></td></tr>}
                  </tbody>
                </table>
              </div>
              {activeVideoRules?.hasMultiImageReferencePricing ? (
                <div className="a-form__pair">
                  <LedgerField
                    label="免费输入图片数（MiniMax）"
                    hint="海螺 H3 多参考图生视频规则：单次请求前 N 张参考图片免收附加费（官方默认 5 张）。"
                  >
                    <AdminNumberInput mode="integer" value={modelDraft.freeImageCount} onValueChange={(val) => setModelDraft({ ...modelDraft, freeImageCount: Math.max(0, Number(val) || 0) })} />
                  </LedgerField>
                  <LedgerField
                    label="超额图片 CNY/张（MiniMax）"
                    hint="当单次多参考图数量超出左侧免费张数后，每超额 1 张参考图叠加的人民币成本。"
                  >
                    <AdminNumberInput mode="decimal" value={modelDraft.extraImageCNY} onValueChange={(extraImageCNY) => setModelDraft({ ...modelDraft, extraImageCNY })} />
                  </LedgerField>
                </div>
              ) : null}
              <div className="a-banner a-banner--info">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5h.01" /></svg>
                <div><strong style={{ fontSize: 13 }}>此处填写上游厂商人民币原生成本</strong><div className="a-hint">百炼与海螺按「输出秒数 × 单价」核算，火山 Seedance 按「输出百万视频 Token × 单价」核算，GASIC 按单条固定单价核算；面向用户的积分定价统一在「路由模型」页维护。</div></div>
              </div>
            </FormSection>
          </form>
        </Drawer>
      ) : null}

      {videoTest ? (
        <Drawer
          stacked
          wide
          title="视频模型测试"
          description={`${videoTest.account.name} · ${videoTest.model.display_name || videoTest.model.model_code} · ${videoTest.model.model_code}`}
          headerAside={<Badge tone={videoTest.test?.status === "succeeded" ? "success" : videoTest.test?.status === "failed" ? "danger" : "neutral"}>{videoTest.test?.status || "待测试"}</Badge>}
          onClose={() => { if (!videoTest.submitting) setVideoTest(null); }}
          footer={(
            <>
              <div className="lr-spacer" />
              <Button variant="ghost" disabled={videoTest.submitting} onClick={() => setVideoTest(null)}>关闭</Button>
              <Button variant="primary" disabled={videoTest.submitting || videoTest.test?.status === "queued" || videoTest.test?.status === "running"} onClick={() => void startVideoTest()}>
                {videoTest.submitting || videoTest.test?.status === "queued" || videoTest.test?.status === "running" ? "测试中..." : "开始测试"}
              </Button>
            </>
          )}
        >
          <FormSection index={1} title="测试参数" description="测试会直接调用真实上游视频模型；请使用可公开访问的输入 URL。">
            <LedgerField label="任务类型">
              <select className="a-select" value={videoTest.taskType} onChange={(event) => setVideoTest({ ...videoTest, taskType: event.target.value, inputs: {}, test: undefined, error: undefined })}>
                {videoTest.model.task_types.map((task) => <option key={task} value={task}>{videoTaskLabel(task)}</option>)}
              </select>
            </LedgerField>
            <LedgerField label="提示词" hint="用于验证模型是否接受当前任务类型与参数。">
              <textarea className="a-textarea" rows={4} value={videoTest.prompt} onChange={(event) => setVideoTest({ ...videoTest, prompt: event.target.value, test: undefined, error: undefined })} />
            </LedgerField>
            <div className="a-form__pair">
              <LedgerField label="时长（秒）">
                <select className="a-select" value={videoTest.duration} onChange={(event) => setVideoTest({ ...videoTest, duration: event.target.value, test: undefined, error: undefined })}>
                  {videoTestDurations.map((value) => <option key={value} value={value}>{value} 秒</option>)}
                </select>
              </LedgerField>
              <LedgerField label="分辨率">
                <select className="a-select" value={videoTest.resolution} onChange={(event) => setVideoTest({ ...videoTest, resolution: event.target.value, test: undefined, error: undefined })}>
                  {videoTestResolutions.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </LedgerField>
            </div>
            <div className="a-form__pair">
              <LedgerField label="比例">
                <select className="a-select" value={videoTest.ratio} onChange={(event) => setVideoTest({ ...videoTest, ratio: event.target.value, test: undefined, error: undefined })}>
                  {videoTestRatios.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </LedgerField>
              <LedgerField label="音频">
                <div className="flex min-h-[38px] items-center">
                  <AdminSwitch
                    checked={videoTest.audio}
                    onCheckedChange={(checked) => setVideoTest({ ...videoTest, audio: checked, test: undefined, error: undefined })}
                    label={videoTest.audio ? "生成音频" : "静音"}
                  />
                </div>
              </LedgerField>
            </div>
            {videoTestInputRoles(videoTest.taskType).map((role) => (
              <LedgerField key={role.role} label={role.label} hint={role.hint}>
                <input
                  className="a-input"
                  value={videoTest.inputs[role.role] || ""}
                  placeholder="https://..."
                  onChange={(event) => setVideoTest({ ...videoTest, inputs: { ...videoTest.inputs, [role.role]: event.target.value }, test: undefined, error: undefined })}
                />
              </LedgerField>
            ))}
          </FormSection>

          <FormSection index={2} title="测试结果" description="进度会每 2 秒刷新；完成后在此直接播放返回的视频。">
            {videoTest.submitting || videoTest.test?.status === "queued" || videoTest.test?.status === "running" ? (
              <section className="cfg-test-media" aria-live="polite" aria-busy="true">
                <div className="a-skeleton cfg-test-media__frame" />
                <div className="cfg-test-media__status">
                  <div className="cfg-test-progress" role="progressbar" aria-label="正在生成测试视频"><i /></div>
                  <strong>正在请求视频上游...</strong>
                  <span className="a-hint">视频生成通常需要数十秒；完成后会在此显示播放器。</span>
                </div>
              </section>
            ) : videoTest.error || videoTest.test?.status === "failed" ? (
              <InlineFeedback tone="danger" message={videoTest.error || videoTest.test?.error || "视频模型测试失败"} />
            ) : videoTest.test?.artifacts?.length ? (
              <section className="cfg-test-media">
                <video className="cfg-test-media__video" controls preload="metadata" src={videoTest.test.artifacts[0].url} aria-label="视频模型测试结果" />
                <div className="cfg-test-meta">
                  <Badge tone="success">已完成</Badge>
                  <Badge>{videoTest.test.model_code}</Badge>
                  <Badge>{videoTest.test.task_type}</Badge>
                  {videoTest.test.provider_job_id ? <Badge>上游任务 {videoTest.test.provider_job_id}</Badge> : null}
                </div>
                <span className="a-hint">结果 URL 由上游临时签发；过期后请重新测试。</span>
              </section>
            ) : videoTest.test?.status === "succeeded" ? (
              <div className="cfg-test-media__missing">上游已完成，但没有返回可播放的视频地址。</div>
            ) : (
              <section className="cfg-test-media__idle">
                <VideoIcon aria-hidden="true" />
                <strong>尚无测试结果</strong>
                <span className="a-hint">填写参数后开始测试，视频会显示在这里。</span>
              </section>
            )}
          </FormSection>
        </Drawer>
      ) : null}

      {deleteTarget ? (
        <Modal
          title={deleteTarget.kind === "account" ? "删除视频账号" : "删除视频真实模型"}
          detail={deleteTarget.kind === "account" ? deleteTarget.account.name : `${deleteTarget.account.name} / ${deleteTarget.model.model_code}`}
          onClose={() => { if (!deleting) setDeleteTarget(null); }}
          footer={<><Button variant="ghost" disabled={deleting} onClick={() => setDeleteTarget(null)}>取消</Button><Button variant="danger" disabled={deleting} onClick={() => void confirmDelete()}>{deleting ? "删除中..." : "确认删除"}</Button></>}
        >
          {mutationError ? <InlineFeedback tone="danger" message={mutationError} /> : null}
          <p className="m-0 text-sm leading-6 text-[var(--a-ink-2)]">删除后该配置不再参与新请求；历史任务仍按已保存的能力与费率快照展示。</p>
        </Modal>
      ) : null}
    </section>
  );
}

function videoAccountColumns({ models, onEdit, onConfigureModels, onDelete }: {
  models: Record<string, ModelAccountModel[]>;
  onEdit: (account: ModelAccount) => void;
  onConfigureModels: (account: ModelAccount) => void;
  onDelete: (account: ModelAccount) => void;
}): ColumnDef<ModelAccount>[] {
  return [
    {
      key: "account",
      title: "账号名称",
      width: "minmax(200px,1.8fr)",
      render: (account) => (
        <span className="cfg-account-cell">
          <span className="cfg-account-cell__logo">{account.name.slice(0, 1).toUpperCase()}</span>
          <span className="a-cell-stack"><strong>{account.name}</strong></span>
        </span>
      ),
    },
    { key: "adapter", title: "接入平台", width: "minmax(130px,1fr)", render: (account) => <Badge tone="primary">{adapterBadgeLabel(account.adapter_type)}</Badge> },
    { key: "baseUrl", title: "Base URL", width: "minmax(210px,1.9fr)", kind: "code", render: (account) => <code className="a-mono text-[11.5px]" title={account.base_url}>{account.base_url}</code> },
    { key: "credentials", title: "密钥", width: "minmax(100px,.8fr)", render: (account) => <Badge tone={account.credentials_status?.has_api_key ? "success" : "danger"}>{account.credentials_status?.has_api_key ? "已配置" : "未配置"}</Badge> },
    { key: "models", title: "已配模型", width: "minmax(90px,.7fr)", align: "right", kind: "number", render: (account) => <span className="a-num font-semibold">{models[String(account.id)]?.length ?? 0} 个</span> },
    { key: "status", title: "状态", width: "minmax(86px,.6fr)", render: (account) => <Badge tone={account.status === "enabled" ? "success" : account.status === "error" ? "danger" : "warning"}>{account.status === "enabled" ? "启用" : account.status === "error" ? "异常" : "停用"}</Badge> },
    {
      key: "actions",
      title: "操作",
      width: "minmax(210px,1.3fr)",
      align: "right",
      render: (account) => (
        <span className="a-row-actions">
          <button className="a-row-btn" type="button" onClick={() => onEdit(account)}>编辑</button>
          <button className="a-row-btn a-row-btn--primary" type="button" onClick={() => onConfigureModels(account)}>模型配置</button>
          <button className="a-icon-btn" style={{ width: 32, height: 32 }} type="button" aria-label={`删除账号 ${account.name}`} title="删除账号" onClick={() => onDelete(account)}><Trash2 className="size-4" /></button>
        </span>
      ),
    },
  ];
}

function blankAccount(): AccountDraft {
  return { name: "", adapter: "bailian", baseURL: getVideoAdapterProfile("bailian").defaultBaseUrl, apiKey: "", status: "enabled", priority: 1, weight: 100, concurrency: 5, timeout: 300000, artifactHosts: [], artifactHostsEnabled: false };
}

function editAccount(row: ModelAccount): AccountDraft {
  return {
    row,
    name: row.name,
    adapter: row.adapter_type === "minimax" ? "minimax" : row.adapter_type === "gasic" ? "gasic" : row.adapter_type === "bailian" ? "bailian" : "seedance",
    baseURL: row.base_url,
    apiKey: "",
    status: row.status,
    priority: row.priority,
    weight: row.weight,
    concurrency: row.concurrency_limit,
    timeout: row.timeout_ms,
    artifactHosts: videoArtifactHosts(row.extra),
    artifactHostsEnabled: videoArtifactHostsEnabled(row.extra),
  };
}

function blankModel(account: ModelAccount): ModelDraft {
  const minimax = account.adapter_type === "minimax";
  const gasic = account.adapter_type === "gasic";
  const bailian = account.adapter_type === "bailian";
  const seedance = account.adapter_type === "seedance";
  const resolutions = minimax ? ["768p", "2k"] : bailian || gasic ? ["480p", "720p", "1080p"] : ["720p", "1080p"];
  return {
    account,
    modelCode: "",
    displayName: "",
    taskTypes: ["text_to_video"],
    durationMode: gasic ? "discrete" : "range",
    durationMin: minimax || seedance ? 4 : 2,
    durationMax: bailian ? 45 : seedance ? 30 : 15,
    durations: ["5", "10"],
    resolutions,
    ratios: bailian ? ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16", "adaptive"] : ["16:9", "9:16", "1:1", "adaptive"],
    audioModes: minimax ? ["silent", "generated"] : ["silent", "generated"],
    providerMaxN: 1,
    promptMaxRunes: bailian ? 25000 : minimax ? 7000 : 2000,
    inputFormats: account.adapter_type === "minimax" ? ["jpg", "jpeg", "png", "webp", "heic", "heif"] : ["jpg", "jpeg", "png", "webp", "bmp", "tiff", "gif", "heic", "heif"],
    inputMaxMB: 30,
    rateRows: minimax
      ? { "768p": { primary: "0.50000", secondary: "0.50000" }, "2k": { primary: "0.80000", secondary: "0.80000" } }
      : bailian
        ? { "480p": { primary: "0.30000", secondary: "0.30000" }, "720p": { primary: "0.60000", secondary: "0.60000" }, "1080p": { primary: "1.20000", secondary: "1.20000" } }
        : gasic
          ? { per_task: { primary: "2.00000", secondary: "" } }
          : { "720p": { primary: "46.00000", secondary: "28.00000" }, "1080p": { primary: "51.00000", secondary: "31.00000" } },
    freeImageCount: 5,
    extraImageCNY: "0.20000",
    validationStatus: "verified",
    enabled: false,
  };
}

function editModel(account: ModelAccount, row: ModelAccountModel, snapshot: AdminVideoConfiguration | null): ModelDraft {
  const capabilitySummary = snapshot?.capabilities.find((item) => String(item.account_model_id) === String(row.id));
  const capability = capabilitySummary?.capability as Record<string, any> | undefined;
  const allTasks = Object.values(capability?.task_types ?? {}) as Array<Record<string, any>>;
  const task = allTasks[0];
  const imageInput = allTasks
    .flatMap((t) => Object.values((t?.inputs ?? {}) as Record<string, any>))
    .find((inp: any) => Array.isArray(inp?.media_types) && inp.media_types.includes("image")) as Record<string, any> | undefined;
  const fallbackInput = Object.values(task?.inputs ?? {})[0] as Record<string, any> | undefined;
  const input = imageInput ?? fallbackInput;
  const unionRatios = Array.from(
    new Set(allTasks.flatMap((t) => (Array.isArray(t?.aspect_ratios) ? t.aspect_ratios.map(String) : []))),
  );
  const unionResolutions = Array.from(
    new Set(allTasks.flatMap((t) => (Array.isArray(t?.resolutions) ? t.resolutions.map(String) : []))),
  );
  const unionAudioModes = Array.from(
    new Set(allTasks.flatMap((t) => (Array.isArray(t?.audio_modes) ? t.audio_modes.map(String) : []))),
  );

  let durationMode: VideoDurationMode = "discrete";
  let durationMin = 2;
  let durationMax = 15;
  let durations: string[] = ["5"];
  const rawDur = task?.durations;
  if (rawDur && typeof rawDur.min === "number" && typeof rawDur.max === "number" && rawDur.max >= rawDur.min && rawDur.max > 0) {
    durationMode = "range";
    durationMin = rawDur.min;
    durationMax = rawDur.max;
    durations = Array.from(new Set([String(rawDur.min), "5", "10", "15", String(rawDur.max)])).filter(
      (v) => Number(v) >= rawDur.min && Number(v) <= rawDur.max,
    );
  } else if (Array.isArray(rawDur?.values) && rawDur.values.length > 0) {
    const sortedVals = [...rawDur.values].map(Number).filter((n) => Number.isInteger(n) && n > 0).sort((a, b) => a - b);
    const isContiguousRange =
      sortedVals.length >= 6 && sortedVals.every((val, idx) => idx === 0 || val === sortedVals[idx - 1]! + 1);
    if (isContiguousRange) {
      durationMode = "range";
      durationMin = sortedVals[0]!;
      durationMax = sortedVals[sortedVals.length - 1]!;
      durations = [String(durationMin), String(durationMax)];
    } else {
      durationMode = "discrete";
      durations = sortedVals.map(String);
    }
  }

  let resolutionDurations: Record<string, number[]> | undefined;
  if (task?.resolution_durations && typeof task.resolution_durations === "object") {
    const entries = Object.entries(task.resolution_durations as Record<string, any>).flatMap(([res, spec]) => {
      const vals = Array.isArray(spec?.values) ? spec.values.map(Number).filter((n: number) => n > 0) : [];
      return vals.length ? [[res.toLowerCase(), vals] as const] : [];
    });
    if (entries.length) {
      resolutionDurations = Object.fromEntries(entries);
    }
  }

  const latestRate = snapshot?.rate_cards
    .filter((item) => String(item.account_model_id) === String(row.id))
    .sort((a, b) => b.rate_version - a.rate_version)[0];
  const rateConfig = latestRate?.rate_config;
  const rateRows = rateConfig && "per_task_cny" in rateConfig
    ? { per_task: { primary: String(rateConfig.per_task_cny ?? ""), secondary: "" } }
    : Object.fromEntries(
        (Object.entries((rateConfig as Record<string, any> | undefined)?.resolutions ?? {}) as [string, Record<string, any>][]).map(([resolution, value]) => [resolution, {
          primary: "output_second_cny" in value ? value.output_second_cny : value.without_input_video_million_tokens_cny,
          secondary: "input_video_second_cny" in value ? value.input_video_second_cny : value.with_input_video_million_tokens_cny ?? "",
        }]),
      );
  const draft: ModelDraft = {
    account,
    row,
    modelCode: row.model_code,
    displayName: row.display_name,
    taskTypes: row.task_types,
    durationMode,
    durationMin,
    durationMax,
    durations,
    resolutionDurations,
    resolutions: unionResolutions.length ? unionResolutions : ["720p"],
    ratios: unionRatios.length ? unionRatios : ["16:9"],
    audioModes: unionAudioModes.length ? unionAudioModes : ["silent"],
    providerMaxN: Number(capability?.provider_native_max_n ?? row.max_image_count ?? 1),
    promptMaxRunes: Number(capability?.prompt_max_runes ?? 2000),
    inputFormats: imageInput
      ? normalizeVideoImageFormatList((imageInput.formats ?? ["jpg", "jpeg", "png", "webp"]).map(String))
      : ["jpg", "jpeg", "png", "webp"],
    inputMaxMB: Math.max(1, Math.round(Number((imageInput ?? input)?.max_bytes ?? 30 * 1024 * 1024) / (1024 * 1024))),
    rateRows,
    freeImageCount: latestRate?.pricing_schema === "minimax_h3_second_v1" ? latestRate.rate_config.free_image_count : 5,
    extraImageCNY: latestRate?.pricing_schema === "minimax_h3_second_v1" ? latestRate.rate_config.extra_image_cny : "0.20000",
    validationStatus: "verified",
    enabled: row.enabled,
  };
  draft.baseline = JSON.stringify(modelSignature(draft));
  return draft;
}

function modelSignature(draft: ModelDraft) {
  return {
    modelCode: draft.modelCode,
    displayName: draft.displayName,
    taskTypes: draft.taskTypes,
    durationMode: draft.durationMode,
    durationMin: draft.durationMin,
    durationMax: draft.durationMax,
    durations: draft.durations,
    resolutionDurations: draft.resolutionDurations,
    resolutions: draft.resolutions,
    ratios: draft.ratios,
    audioModes: draft.audioModes,
    providerMaxN: draft.providerMaxN,
    promptMaxRunes: draft.promptMaxRunes,
    inputFormats: draft.inputFormats,
    inputMaxMB: draft.inputMaxMB,
    rateRows: draft.rateRows,
    freeImageCount: draft.freeImageCount,
    extraImageCNY: draft.extraImageCNY,
    validationStatus: draft.validationStatus,
    enabled: draft.enabled,
  };
}

function videoTaskInputs(task: string, draft: ModelDraft, rules?: EffectiveVideoModelRules) {
  const input = {
    required: true,
    max_count: 1,
    max_bytes: Math.round(draft.inputMaxMB * 1024 * 1024),
    media_types: ["image"],
    formats: [...draft.inputFormats],
  };
  const optional = { ...input, required: false };
  const videoMaxBytes = Math.round((rules?.videoMaxMB ?? 100) * 1024 * 1024);
  const videoInput = { ...input, media_types: ["video"], formats: ["video/mp4", "video/quicktime"] };
  if (task === "image_to_video") return { inputs: { first_frame: input } };
  if (task === "first_last_frame_to_video") return { inputs: { first_frame: input, last_frame: { ...input } } };
  if (task === "reference_to_video") {
    const inputs: Record<string, unknown> = {};
    const maxImgs = rules?.maxRefImages ?? 10;
    const maxVids = rules?.maxRefVideos ?? 5;
    const maxAuds = rules?.maxRefAudios ?? 3;
    if (maxImgs > 0) {
      inputs.reference_image = { ...optional, max_count: maxImgs };
    }
    if (maxVids > 0) {
      inputs.reference_video = {
        ...optional,
        media_types: ["video"],
        max_count: maxVids,
        max_bytes: videoMaxBytes,
        formats: ["video/mp4", "video/quicktime"],
      };
    }
    if (maxAuds > 0) {
      inputs.reference_audio = {
        ...optional,
        media_types: ["audio"],
        max_count: maxAuds,
        max_bytes: 15 * 1024 * 1024,
        formats: ["audio/wav", "audio/x-wav", "audio/mpeg"],
      };
    }
    if (!Object.keys(inputs).length) {
      inputs.reference_image = { ...optional, max_count: 1 };
    }
    return {
      inputs,
      min_inputs: 1,
    };
  }
  if (task === "video_edit") {
    const inputs: Record<string, unknown> = {
      reference_video: { ...videoInput, max_bytes: videoMaxBytes },
    };
    if ((rules?.maxRefImages ?? 0) > 0) {
      inputs.reference_image = { ...optional, max_count: rules!.maxRefImages };
    }
    if ((rules?.maxRefAudios ?? 0) > 0) {
      inputs.reference_audio = {
        ...optional,
        media_types: ["audio"],
        max_count: rules!.maxRefAudios,
        max_bytes: 15 * 1024 * 1024,
        formats: ["audio/wav", "audio/x-wav", "audio/mpeg"],
      };
    }
    return { inputs };
  }
  if (task === "video_extend") return { inputs: { reference_video: { ...videoInput, max_bytes: videoMaxBytes } } };
  return { inputs: {} };
}

function validateAccountDraft(draft: AccountDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!draft.name.trim()) errors.name = "请填写账号名称。";
  if (!draft.baseURL.trim()) errors.baseURL = "请填写 Base URL。";
  else if (!/^https?:\/\//i.test(draft.baseURL.trim())) errors.baseURL = "Base URL 必须以 http:// 或 https:// 开头。";
  if (!Number.isFinite(draft.priority) || draft.priority < 0) errors.priority = "优先级必须是非负整数。";
  if (!Number.isFinite(draft.weight) || draft.weight < 0) errors.weight = "权重必须是非负整数。";
  if (!Number.isInteger(draft.concurrency) || draft.concurrency < 1) errors.concurrency = "并发上限必须大于 0。";
  if (!Number.isInteger(draft.timeout) || draft.timeout < 1000) errors.timeout = "超时至少为 1000 毫秒。";
  if (draft.artifactHostsEnabled && !draft.artifactHosts.length) errors.artifactHosts = "启用白名单时至少选择一个结果域名。";
  if (draft.artifactHosts.some((host) => !normalizeVideoArtifactHost(host))) errors.artifactHosts = "请填写精确域名，不含协议、路径或通配符。";
  return errors;
}

function accountDraftDirtyCount(draft: AccountDraft, row?: ModelAccount): number {
  const baseline = row ? editAccount(row) : blankAccount();
  const keys: Array<keyof AccountDraft> = ["name", "adapter", "baseURL", "status", "priority", "weight", "concurrency", "timeout", "artifactHosts", "artifactHostsEnabled"];
  let count = keys.filter((key) => String(draft[key]) !== String(baseline[key])).length;
  if (draft.apiKey) count += 1;
  return count;
}

function validateModelDraft(draft: ModelDraft): Record<string, string> {
  const rules = resolveVideoModelCapabilityRules(draft.account.adapter_type, draft.modelCode, draft.taskTypes);
  const errors: Record<string, string> = {};
  if (!draft.modelCode.trim()) errors.modelCode = "请填写模型代码。";
  if (!draft.taskTypes.length) errors.taskTypes = "至少选择一种视频任务类型。";
  if (rules.supportsNativeBatchN && draft.providerMaxN < 1) errors.providerMaxN = "上游单次并发条数至少为 1。";
  if (draft.promptMaxRunes <= 0) errors.promptMaxRunes = "提示词最大字符数必须大于 0。";
  if (draft.durationMode === "range") {
    if (!Number.isInteger(draft.durationMin) || draft.durationMin < 1) {
      errors.durations = "最短时长必须是大于等于 1 的整数秒。";
    } else if (!Number.isInteger(draft.durationMax) || draft.durationMax > 120) {
      errors.durations = "最长时长必须是 1~120 之间的整数秒。";
    } else if (draft.durationMin > draft.durationMax) {
      errors.durations = "最短时长不能大于最长时长。";
    }
  } else if (!draft.durations.length) {
    errors.durations = "至少选择一个支持时长。";
  }
  if (!draft.resolutions.length) errors.resolutions = "至少选择一个支持分辨率。";
  else if (
    (draft.account.adapter_type === "seedance" && !draft.modelCode.trim().toLowerCase().startsWith("ep-")) ||
    draft.account.adapter_type === "minimax"
  ) {
    const unsupportedRes = draft.resolutions.filter(
      (res) => !rules.resolutionOptions.some((allowed) => allowed.toLowerCase() === res.toLowerCase()),
    );
    if (unsupportedRes.length) {
      errors.resolutions = `当前型号官方计费仅支持 ${rules.resolutionOptions.join(" / ")}，请移除不支持的分辨率：${unsupportedRes.join("、")}。`;
    }
  }
  if (!draft.ratios.length) errors.ratios = "至少选择一个支持比例。";
  if (rules.supportsAudioGeneration && !draft.audioModes.length) errors.audioModes = "至少选择一个音频模式。";
  if (rules.hasImageInputs) {
    if (!draft.inputFormats.length) errors.inputFormats = "至少选择一种输入图片格式。";
    if (draft.inputMaxMB < 1) errors.inputMaxMB = "单张参考图体积上限至少为 1MB。";
  }
  if (draft.account.adapter_type === "gasic") {
    if (!(Number(draft.rateRows["per_task"]?.primary) > 0)) errors.rates = "请填写每条视频的 CNY 费率。";
  } else {
    const missing = draft.resolutions.filter((resolution) => !(Number(draft.rateRows[resolution]?.primary) > 0));
    if (missing.length) errors.rates = `以下分辨率缺少原生费率：${missing.join("、")}。`;
  }
  return errors;
}

function modelDraftDirtyCount(draft: ModelDraft): number {
  if (!draft.row) return draft.modelCode.trim() ? 1 : 0;
  if (!draft.baseline) return 1;
  return JSON.stringify(modelSignature(draft)) === draft.baseline ? 0 : 1;
}

function ensureRateRows(rows: ModelDraft["rateRows"], resolutions: string[]) {
  const next = { ...rows };
  for (const resolution of resolutions) next[resolution] ??= { primary: "", secondary: "" };
  return next;
}

function latestRate(snapshot: AdminVideoConfiguration | null, model: ModelAccountModel) {
  return snapshot?.rate_cards
    .filter((item) => String(item.account_model_id) === String(model.id))
    .sort((a, b) => b.rate_version - a.rate_version)[0];
}

function capabilityFor(snapshot: AdminVideoConfiguration | null, model: ModelAccountModel) {
  return snapshot?.capabilities.find((item) => String(item.account_model_id) === String(model.id));
}

function modelReady(snapshot: AdminVideoConfiguration | null, model: ModelAccountModel) {
  const capability = capabilityFor(snapshot, model);
  const rate = latestRate(snapshot, model);
  return Boolean(model.enabled && capability?.enabled && capability.validation_status === "verified" && rate?.enabled);
}

function primaryRateLabel(adapterType: string) {
  if (adapterType === "minimax" || adapterType === "bailian") return "输出视频 CNY/秒";
  if (adapterType === "gasic") return "每条视频 CNY";
  return "不含输入视频 CNY/百万 Token";
}

function secondaryRateLabel(adapterType: string) {
  if (adapterType === "minimax" || adapterType === "bailian") return "输入视频 CNY/秒";
  return "包含输入视频 CNY/百万 Token";
}

function adapterRateHint(adapterType: string) {
  if (adapterType === "minimax") return "MiniMax 按秒计费";
  if (adapterType === "bailian") return "阿里百炼按秒计费";
  if (adapterType === "gasic") return "Gasic 按次计费";
  return "Seedance Token 计费";
}

function stringList(values: string[]) {
  return values.map((item) => item.trim()).filter(Boolean);
}

function numberList(values: string[]) {
  return values.map(Number).filter((item) => Number.isInteger(item) && item > 0);
}

function videoTaskLabel(value: string) {
  return videoTasks.find((item) => item.value === value)?.label ?? value;
}

function normalizeVideoImageFormatList(values: string[]) {
  const aliasMap: Record<string, string> = {
    "image/jpg": "jpg",
    "image/jpeg": "jpeg",
    "image/png": "png",
    "image/webp": "webp",
    "image/bmp": "bmp",
    "image/tiff": "tiff",
    "image/tif": "tiff",
    "image/gif": "gif",
    "image/heic": "heic",
    "image/heif": "heif",
  };
  const out: string[] = [];
  for (const raw of values) {
    const key = raw.trim().toLowerCase();
    if (!key) continue;
    const canonical = aliasMap[key] ?? key;
    if (!out.includes(canonical)) out.push(canonical);
  }
  return out.length ? out : ["jpg", "jpeg", "png", "webp"];
}

function normalizeRatio(value: string) {
  const trimmed = value.trim();
  if (trimmed.toLowerCase() === "adaptive") return "adaptive";
  const parts = trimmed.split(":").map((item) => Number(item));
  if (parts.length !== 2 || parts.some((item) => !Number.isFinite(item) || item <= 0)) return "";
  const w = Math.round(parts[0]);
  const h = Math.round(parts[1]);
  if ((w === 21 && h === 9) || (w === 9 && h === 21)) return `${w}:${h}`;
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const divisor = gcd(w, h) || 1;
  return `${w / divisor}:${h / divisor}`;
}

function nextVersion(prefix: string, current?: string) {
  const match = current?.match(/(\d+)$/);
  return `${prefix}-v${Number(match?.[1] ?? 0) + 1}`;
}

function errorText(value: unknown) {
  return value instanceof Error ? value.message : "视频模型配置操作失败";
}
type VideoTestInputRole = { role: string; label: string; mediaType: "image" | "video"; hint: string };

const VIDEO_TEST_INPUT_ROLES: Record<string, VideoTestInputRole[]> = {
  image_to_video: [{ role: "first_frame", label: "首帧图片 URL", mediaType: "image", hint: "上游需要可公开访问的图片地址。" }],
  first_last_frame_to_video: [
    { role: "first_frame", label: "首帧图片 URL", mediaType: "image", hint: "上游需要可公开访问的图片地址。" },
    { role: "last_frame", label: "尾帧图片 URL", mediaType: "image", hint: "上游需要可公开访问的图片地址。" },
  ],
  reference_to_video: [{ role: "reference_image", label: "参考图片 URL", mediaType: "image", hint: "用于约束主体或风格。" }],
  video_edit: [{ role: "reference_video", label: "待编辑视频 URL", mediaType: "video", hint: "上游需要可公开访问的视频地址。" }],
  video_extend: [{ role: "reference_video", label: "待延长视频 URL", mediaType: "video", hint: "上游需要可公开访问的视频地址。" }],
};

function videoTestInputRoles(taskType: string): VideoTestInputRole[] {
  return VIDEO_TEST_INPUT_ROLES[taskType] ?? [];
}

function stringOptions(value: unknown, fallback: string[]): string[] {
  if (Array.isArray(value)) {
    const list = value.map((item) => String(item).trim()).filter(Boolean);
    if (list.length) return list;
  }
  if (value && typeof value === "object") {
    if (Array.isArray((value as { values?: unknown }).values)) {
      return stringOptions((value as { values: unknown[] }).values, fallback);
    }
    const min = Number((value as { min?: unknown }).min);
    const max = Number((value as { max?: unknown }).max);
    const step = Math.max(1, Number((value as { step?: unknown }).step) || 1);
    if (Number.isInteger(min) && Number.isInteger(max) && min > 0 && max >= min && max <= 120) {
      const out: string[] = [];
      for (let d = min; d <= max; d += step) out.push(String(d));
      if (out.length) return out;
    }
  }
  return fallback;
}

function withCurrent(values: string[], current?: string): string[] {
  if (!current || values.includes(current)) return values;
  return [current, ...values];
}
