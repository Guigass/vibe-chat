namespace VibeChat.SharedKernel;

public interface IDomainEvent
{
    DateTimeOffset OccurredAt { get; }
}

public abstract class Entity
{
    private readonly List<IDomainEvent> _domainEvents = [];
    public IReadOnlyCollection<IDomainEvent> DomainEvents => _domainEvents;

    protected void AddDomainEvent(IDomainEvent domainEvent) => _domainEvents.Add(domainEvent);
    public void ClearDomainEvents() => _domainEvents.Clear();
}

public abstract class AggregateRoot : Entity;

public readonly record struct TenantId(Guid Value)
{
    public static TenantId New() => new(Guid.NewGuid());
    public static TenantId Empty => new(Guid.Empty);
    public override string ToString() => Value.ToString();
}

public readonly record struct UserId(Guid Value)
{
    public static UserId New() => new(Guid.NewGuid());
    public static UserId Empty => new(Guid.Empty);
    public override string ToString() => Value.ToString();
}

public readonly record struct WorkspaceId(Guid Value)
{
    public static WorkspaceId New() => new(Guid.NewGuid());
    public static WorkspaceId Empty => new(Guid.Empty);
    public override string ToString() => Value.ToString();
}

public readonly record struct ChannelId(Guid Value)
{
    public static ChannelId New() => new(Guid.NewGuid());
    public static ChannelId Empty => new(Guid.Empty);
    public override string ToString() => Value.ToString();
}

public readonly record struct MessageId(Guid Value)
{
    public static MessageId New() => new(Guid.NewGuid());
    public static MessageId Empty => new(Guid.Empty);
    public override string ToString() => Value.ToString();
}

public sealed record Error(string Code, string Message)
{
    public static Error None => new("None", string.Empty);
}

public class Result
{
    protected Result(bool isSuccess, Error error)
    {
        IsSuccess = isSuccess;
        Error = error;
    }

    public bool IsSuccess { get; }
    public bool IsFailure => !IsSuccess;
    public Error Error { get; }

    public static Result Success() => new(true, Error.None);
    public static Result Failure(Error error) => new(false, error);
    public static Result<T> Success<T>(T value) => new(value, true, Error.None);
    public static Result<T> Failure<T>(Error error) => new(default, false, error);
}

public sealed class Result<T> : Result
{
    internal Result(T? value, bool isSuccess, Error error)
        : base(isSuccess, error)
    {
        Value = value;
    }

    public T? Value { get; }
}

public interface IClock
{
    DateTimeOffset UtcNow { get; }
}

public sealed class SystemClock : IClock
{
    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow;
}

/// <summary>Masks secrets for admin/API responses (B-069). Never log or return clear values.</summary>
public static class SecretMasking
{
    public static bool IsConfigured(string? value) =>
        !string.IsNullOrWhiteSpace(value)
        && !string.Equals(value.Trim(), "CHANGE_ME", StringComparison.OrdinalIgnoreCase);

    /// <summary>Returns null when not configured; otherwise ••••last4 (or •••• when too short).</summary>
    public static string? Mask(string? value)
    {
        if (!IsConfigured(value))
        {
            return null;
        }

        var trimmed = value!.Trim();
        return trimmed.Length <= 4 ? "••••" : $"••••{trimmed[^4..]}";
    }

    public static string Suffix(string? value)
    {
        if (!IsConfigured(value))
        {
            return string.Empty;
        }

        var trimmed = value!.Trim();
        return trimmed.Length <= 4 ? trimmed : trimmed[^4..];
    }

    public static string? MaskFromSuffix(string? suffix) =>
        string.IsNullOrWhiteSpace(suffix) ? null : $"••••{suffix.Trim()}";
}

/// <summary>AES-GCM envelope for external credentials at rest (ADR-020). Never log these bytes.</summary>
public sealed class EncryptedSecretEnvelope
{
    public const short CurrentFormatVersion = 1;
    public const int NonceLength = 12;
    public const int TagLength = 16;

    public byte[]? Ciphertext { get; set; }
    public byte[]? Nonce { get; set; }
    public byte[]? Tag { get; set; }
    public int? KeyVersion { get; set; }
    public short? FormatVersion { get; set; }
    public string? MaskSuffix { get; set; }
    public DateTimeOffset? RotatedAt { get; set; }

    public bool IsPresent =>
        Ciphertext is { Length: > 0 }
        && Nonce is { Length: NonceLength }
        && Tag is { Length: TagLength }
        && KeyVersion is > 0
        && FormatVersion is > 0;

    public void Clear()
    {
        Ciphertext = null;
        Nonce = null;
        Tag = null;
        KeyVersion = null;
        FormatVersion = null;
        MaskSuffix = null;
        RotatedAt = null;
    }

    public void CopyFrom(EncryptedSecretEnvelope source)
    {
        Ciphertext = source.Ciphertext is null ? null : source.Ciphertext.ToArray();
        Nonce = source.Nonce is null ? null : source.Nonce.ToArray();
        Tag = source.Tag is null ? null : source.Tag.ToArray();
        KeyVersion = source.KeyVersion;
        FormatVersion = source.FormatVersion;
        MaskSuffix = source.MaskSuffix;
        RotatedAt = source.RotatedAt;
    }
}

public static class Permissions
{
    public static class Workspace
    {
        public const string Read = "workspace.read";
        public const string Manage = "workspace.manage";
        public const string Admin = "workspace.admin";
        public const string Import = "workspace.import";
    }

    public static class Support
    {
        public const string Read = "support.read";
        public const string Bundle = "support.bundle";
        public const string Repair = "support.repair";
    }

    public static class Channel
    {
        public const string Read = "channel.read";
        public const string Create = "channel.create";
        public const string Manage = "channel.manage";
        public const string MentionAll = "channel.mention_all";
    }

    public static class Message
    {
        public const string Read = "message.read";
        public const string Send = "message.send";
        public const string React = "message.react";
        public const string EditOwn = "message.edit.own";
        public const string EditAny = "message.edit.any";
        public const string DeleteOwn = "message.delete.own";
        public const string DeleteAny = "message.delete.any";
        public const string Pin = "message.pin";
        public const string HistoryRead = "message.history.read";
        public const string Move = "message.move";
    }

    public static class Files
    {
        public const string Upload = "file.upload";
        public const string Download = "file.download";
        public const string QuarantineManage = "file.quarantine.manage";
    }

    public static class Search
    {
        public const string Messages = "search.messages";
    }

    public static class Admin
    {
        public const string Dashboard = "admin.dashboard";
        public const string Brand = "admin.brand";
    }

    public static class Ai
    {
        public const string Summarize = "ai.summarize";
        public const string SuggestReply = "ai.suggest_reply";
        public const string Transcribe = "ai.transcribe";
        public const string Search = "ai.search";
        public const string ManageBots = "ai.bot.manage";
        public const string ApproveTools = "ai.bot.approve";
        public const string ManageSkills = "ai.skill.manage";
        public const string ManageKnowledge = "ai.knowledge.manage";
        public const string AuditRead = "ai.audit.read";
    }

    public static class Announcement
    {
        public const string Publish = "announcement.publish";
        public const string Acknowledge = "announcement.acknowledge";
    }

    public static class Conversation
    {
        public const string TopicCreate = "conversation.topic.create";
        public const string TopicManage = "conversation.topic.manage";
    }

    public static class Knowledge
    {
        public const string View = "knowledge.view";
        public const string Edit = "knowledge.edit";
        public const string Manage = "knowledge.manage";
    }

    public static class Forms
    {
        public const string Create = "form.create";
        public const string Publish = "form.publish";
        public const string Submit = "form.submit";
        public const string Review = "form.review";
    }

    public static class Automation
    {
        public const string Manage = "automation.manage";
        public const string Notify = "automation.notify";
        public const string Connector = "automation.connector";
    }

    public static class Incident
    {
        public const string Manage = "incident.manage";
        public const string Export = "incident.export";
    }

    public static class Connector
    {
        public const string Manage = "connector.manage";
    }

    public static class Compliance
    {
        public const string Hold = "compliance.hold";
        public const string Discovery = "compliance.discovery";
        public const string Dlp = "compliance.dlp";
        public const string Policy = "compliance.policy";
    }

    public static class Security
    {
        public const string AuditExport = "security.audit.export";
    }

    public static class Billing
    {
        public const string Read = "billing.read";
    }

    public static class Integration
    {
        public const string Read = "integration.read";
        public const string Manage = "integration.manage";
        public const string McpManage = "integration.mcp.manage";
    }

    public static class Live
    {
        public const string Share = "live.share";
        public const string Record = "live.record";
    }
}

public enum Role
{
    PlatformOwner = 0,
    WorkspaceOwner = 1,
    Admin = 2,
    Moderator = 3,
    Auditor = 4,
    Member = 5,
    Guest = 6,
    Bot = 7
}
